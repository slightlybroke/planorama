import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlanoramaServer } from '../../src/server/app.mjs';

async function startTestServer(overrides = {}) {
  const { server } = createPlanoramaServer({
    config: {
      port: 0,
      host: '127.0.0.1',
      serverApiKey: 'AIzaSyServerHiddenKey123456789',
      rateLimitWindowMs: 60_000,
      rateLimitMaxRequests: 100,
      rateLimitAiMaxRequests: 25,
      ...overrides,
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl };
}

test('HTTP server serves security headers, health, config without leaking key, and blocks traversal', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const home = await fetch(`${baseUrl}/`);
    assert.equal(home.status, 200);
    assert.ok(home.headers.get('content-security-policy')?.includes("object-src 'none'"));
    assert.equal(home.headers.get('x-frame-options'), 'DENY');
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');

    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.serverKeyConfigured, true);

    const cfg = await fetch(`${baseUrl}/api/config`);
    const cfgText = await cfg.text();
    assert.equal(cfg.status, 200);
    assert.equal(cfgText.includes('AIzaSyServerHiddenKey'), false);

    // Path traversal blocked
    const trav = await fetch(`${baseUrl}/assets/../../package.json`);
    assert.equal(trav.status, 404);

    // Cross-site Fetch Metadata blocked
    const csrf = await fetch(`${baseUrl}/api/intake`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({ mode: 'demo', text: 'Hackathon' }),
    });
    assert.equal(csrf.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('API validates request schema, rejects invalid brief, handles intake -> plan -> refine -> pdf', async () => {
  const { server, baseUrl } = await startTestServer({ serverApiKey: '' });
  try {
    // Missing Gemini key returns 401 without silent demo fallback
    const noKeyRes = await fetch(`${baseUrl}/api/intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'gemini', text: 'Hackathon for 100 students' }),
    });
    assert.equal(noKeyRes.status, 401);

    // Invalid brief on /api/plan returns 400
    const badPlan = await fetch(`${baseUrl}/api/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'demo', event: { type: 'Hackathon', briefConfirmed: false } }),
    });
    assert.equal(badPlan.status, 400);

    // Oversized body returns 413
    const huge = await fetch(`${baseUrl}/api/intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'demo', text: 'x'.repeat(360_000) }),
    });
    assert.equal(huge.status, 413);

    // Intake -> Plan -> Refine -> PDF end-to-end
    const intake = await fetch(`${baseUrl}/api/intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'demo',
        today: '2026-12-09',
        text: 'College hackathon for 150 students on 2027-02-20 with budget 80000 rupees',
      }),
    });
    assert.equal(intake.status, 200);
    const intakeJson = await intake.json();
    assert.deepEqual(intakeJson.missing, []);

    const confirmedEvent = { ...intakeJson.event, briefConfirmed: true };
    const planRes = await fetch(`${baseUrl}/api/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'demo', today: '2026-12-09', event: confirmedEvent }),
    });
    assert.equal(planRes.status, 200);
    const ndjsonLines = (await planRes.text())
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    const finalMsg = ndjsonLines.find((m) => m.type === 'result');
    assert.ok(finalMsg);
    assert.equal(finalMsg.payload.approved, true);

    const refineRes = await fetch(`${baseUrl}/api/refine`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'demo',
        today: '2026-12-09',
        event: confirmedEvent,
        plan: finalMsg.payload.plan,
        instruction: 'Reduce the budget by 15%',
      }),
    });
    assert.equal(refineRes.status, 200);
    const refineJson = await refineRes.json();
    assert.equal(refineJson.event.budget, 68000);

    const pdfRes = await fetch(`${baseUrl}/api/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: refineJson.event,
        plan: refineJson.plan,
        mode: 'demo',
        edited: false,
      }),
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 8).toString('utf8'), '%PDF-1.4');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('rate limiter enforces 429 with Retry-After when threshold exceeded', async () => {
  const { server, baseUrl } = await startTestServer({ rateLimitAiMaxRequests: 2 });
  try {
    const reqInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'demo', text: 'Workshop for 20 guests' }),
    };
    assert.equal((await fetch(`${baseUrl}/api/intake`, reqInit)).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/intake`, reqInit)).status, 200);
    const limited = await fetch(`${baseUrl}/api/intake`, reqInit);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('proxy-trusted HSTS, True-Client-IP rate isolation, and WebP social preview serving', async () => {
  const untrusted = await startTestServer({ trustProxy: false });
  try {
    const spoofProto = await fetch(`${untrusted.baseUrl}/api/health`, {
      headers: { 'X-Forwarded-Proto': 'https' },
    });
    assert.equal(spoofProto.headers.get('strict-transport-security'), null);

    const webpRes = await fetch(`${untrusted.baseUrl}/assets/og-preview.webp`);
    assert.equal(webpRes.status, 200);
    assert.equal(webpRes.headers.get('content-type'), 'image/webp');
  } finally {
    await new Promise((resolve) => untrusted.server.close(resolve));
  }

  const trusted = await startTestServer({ trustProxy: true, rateLimitAiMaxRequests: 1 });
  try {
    const httpsViaProxy = await fetch(`${trusted.baseUrl}/api/health`, {
      headers: { 'X-Forwarded-Proto': 'https' },
    });
    assert.ok(httpsViaProxy.headers.get('strict-transport-security')?.includes('max-age=31536000'));

    const reqForIp = (ip) =>
      fetch(`${trusted.baseUrl}/api/intake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'True-Client-IP': ip },
        body: JSON.stringify({ mode: 'demo', text: 'Hackathon for 50 guests' }),
      });

    assert.equal((await reqForIp('198.51.100.10')).status, 200);
    assert.equal((await reqForIp('198.51.100.11')).status, 200);
    assert.equal((await reqForIp('198.51.100.10')).status, 429);
  } finally {
    await new Promise((resolve) => trusted.server.close(resolve));
  }
});
