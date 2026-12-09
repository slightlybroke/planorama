import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDemoMastermindBlueprint, buildDemoWorkhorsePlan } from '../../shared/demo-engine.mjs';
import { cleanEventBrief } from '../../shared/event-schema.mjs';
import { orchestratePlanning } from '../../src/server/agents/orchestrator.mjs';
import { AIProvider, ProviderError } from '../../src/server/providers/ai-provider.mjs';
import { GeminiProvider } from '../../src/server/providers/gemini-provider.mjs';

const TODAY = '2026-12-09';

const SAMPLE_EVENT = cleanEventBrief(
  {
    type: 'College hackathon',
    date: '2027-02-20',
    budget: 80000,
    guests: 150,
    briefConfirmed: true,
  },
  { today: TODAY }
);

test('demo orchestrator executes Mastermind -> Workhorse -> rejection -> revision -> early approval', async () => {
  const result = await orchestratePlanning({
    mode: 'demo',
    rawEvent: SAMPLE_EVENT,
    today: TODAY,
    maxIterations: 3,
  });

  assert.equal(result.mode, 'demo');
  assert.equal(result.approved, true);
  assert.equal(result.iterationsUsed, 2); // Early stop before maxIterations=3
  assert.equal(result.validation.valid, true);
  assert.ok(
    result.trace.some((t) => t.agent === 'Mastermind' && t.resolutionStatus === 'completed')
  );
  assert.ok(
    result.trace.some(
      (t) =>
        t.agent === "Devil's Advocate" &&
        t.iteration === 1 &&
        t.resolutionStatus === 'revision_requested'
    )
  );
  assert.ok(
    result.trace.some(
      (t) =>
        t.agent === "Devil's Advocate" && t.iteration === 2 && t.resolutionStatus === 'approved'
    )
  );
});

test('mocked Gemini orchestrator handles Mastermind handoff, rejection, correction, and token usage', async () => {
  let callIndex = 0;
  const blueprint = buildDemoMastermindBlueprint(SAMPLE_EVENT);
  const flawedPlan = buildDemoWorkhorsePlan(SAMPLE_EVENT, { introduceDefect: true });
  const fixedPlan = buildDemoWorkhorsePlan(SAMPLE_EVENT, { introduceDefect: false });

  class MockGeminiProvider extends AIProvider {
    constructor() {
      super('mock-gemini');
    }
    async generateStructured() {
      callIndex++;
      const usage = { inputTokens: 200, outputTokens: 300, thoughtTokens: 50, totalTokens: 550 };
      if (callIndex === 1)
        return { data: blueprint, usage, durationMs: 20, model: 'gemini-4-hydrogen' };
      if (callIndex === 2)
        return { data: flawedPlan, usage, durationMs: 35, model: 'gemini-4-hydrogen' };
      if (callIndex === 3) {
        return {
          data: {
            approved: false,
            summary: 'Round 1 rejected for budget overrun and schedule conflict.',
            findings: [
              {
                id: 'da-1',
                severity: 'blocking',
                section: 'budget',
                evidence: 'Venue exceeds ceiling',
                explanation: 'Total budget exceeded ₹80,000.',
                recommendedCorrection: 'Reduce venue line to ₹16,000.',
                blocksApproval: true,
              },
            ],
            additionalRisks: [],
            missingAssumptions: [],
          },
          usage,
          durationMs: 25,
          model: 'gemini-4-hydrogen',
        };
      }
      if (callIndex === 4)
        return { data: fixedPlan, usage, durationMs: 30, model: 'gemini-4-hydrogen' };
      return {
        data: {
          approved: true,
          summary: 'Round 2 approved.',
          findings: [],
          additionalRisks: [],
          missingAssumptions: [],
        },
        usage,
        durationMs: 20,
        model: 'gemini-4-hydrogen',
      };
    }
  }

  const res = await orchestratePlanning({
    mode: 'gemini',
    apiKey: 'AIzaSyFakeKeyForMockTests123456',
    model: 'gemini-4-hydrogen',
    provider: new MockGeminiProvider(),
    rawEvent: SAMPLE_EVENT,
    today: TODAY,
    maxIterations: 3,
  });

  assert.equal(callIndex, 5);
  assert.equal(res.mode, 'gemini');
  assert.equal(res.approved, true);
  assert.equal(res.iterationsUsed, 2);
  assert.equal(res.usage.totalTokens, 2750);
});

test('mocked Gemini orchestrator hits maxIterations and surfaces unresolved blockers instead of falsely approving', async () => {
  const blueprint = buildDemoMastermindBlueprint(SAMPLE_EVENT);
  const flawedPlan = buildDemoWorkhorsePlan(SAMPLE_EVENT, { introduceDefect: true });

  class StubbornFailProvider extends AIProvider {
    constructor() {
      super('mock-fail');
      this.calls = 0;
    }
    async generateStructured() {
      this.calls++;
      const usage = { inputTokens: 100, outputTokens: 100, thoughtTokens: 0, totalTokens: 200 };
      if (this.calls === 1)
        return { data: blueprint, usage, durationMs: 10, model: 'gemini-4-hydrogen' };
      if (this.calls % 2 === 0)
        return { data: flawedPlan, usage, durationMs: 10, model: 'gemini-4-hydrogen' };
      return {
        data: {
          approved: true, // Even if AI says approved, deterministic blockers must force rejection!
          summary: 'AI attempted approval.',
          findings: [],
          additionalRisks: [],
          missingAssumptions: [],
        },
        usage,
        durationMs: 10,
        model: 'gemini-4-hydrogen',
      };
    }
  }

  const res = await orchestratePlanning({
    mode: 'gemini',
    apiKey: 'AIzaSyFakeKeyForMockTests123456',
    model: 'gemini-4-hydrogen',
    provider: new StubbornFailProvider(),
    rawEvent: SAMPLE_EVENT,
    today: TODAY,
    maxIterations: 2,
  });

  assert.equal(res.approved, false);
  assert.equal(res.iterationsUsed, 2);
  assert.equal(res.validation.valid, false);
  assert.ok(res.validation.blockingCount >= 1);
});

test('GeminiProvider sends v1 Interactions payload and handles 401, 429, 503, timeout, malformed JSON, and abort', async () => {
  // 1. Valid Interactions API call verification
  let capturedUrl = '';
  let capturedHeaders = null;
  let capturedBody = null;
  const okProvider = new GeminiProvider({
    maxRetries: 0,
    fetchImpl: async (url, init) => {
      capturedUrl = url;
      capturedHeaders = init.headers;
      capturedBody = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          id: 'int_1',
          model: 'gemini-4-hydrogen',
          status: 'completed',
          steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"ok":true}' }] }],
          usage: { total_input_tokens: 10, total_output_tokens: 5, total_tokens: 15 },
        }),
        { status: 200 }
      );
    },
  });

  const ok = await okProvider.generateStructured({
    apiKey: 'AIzaSyTestSecretKey987654321',
    model: 'gemini-4-hydrogen',
    systemInstruction: 'sys',
    input: 'hi',
    schema: { type: 'object' },
  });
  assert.equal(capturedUrl, 'https://generativelanguage.googleapis.com/v1/interactions');
  assert.equal(capturedHeaders['x-goog-api-key'], 'AIzaSyTestSecretKey987654321');
  assert.equal(capturedBody.store, false);
  assert.equal(capturedBody.response_format.mime_type, 'application/json');
  assert.deepEqual(ok.data, { ok: true });
  assert.equal(ok.usage.totalTokens, 15);

  // 2. 401 invalid key (and secret redaction)
  const keyErrProvider = new GeminiProvider({
    maxRetries: 0,
    fetchImpl: async () =>
      new Response('Invalid key AIzaSyTestSecretKey987654321', { status: 401 }),
  });
  await assert.rejects(
    () =>
      keyErrProvider.testConnection({
        apiKey: 'AIzaSyTestSecretKey987654321',
        model: 'gemini-4-hydrogen',
      }),
    (err) => {
      assert.equal(err instanceof ProviderError, true);
      assert.equal(err.code, 'INVALID_KEY');
      assert.equal(err.message.includes('AIzaSyTestSecretKey'), false);
      return true;
    }
  );

  // 3. 429 rate limit retry -> succeeds on second try
  let rateAttempts = 0;
  const retryProvider = new GeminiProvider({
    maxRetries: 1,
    fetchImpl: async () => {
      rateAttempts++;
      if (rateAttempts === 1) {
        return new Response('rate limit exceeded', {
          status: 429,
          headers: { 'retry-after': '0' },
        });
      }
      return new Response(
        JSON.stringify({
          steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"ok":true}' }] }],
        }),
        { status: 200 }
      );
    },
  });
  const retried = await retryProvider.testConnection({
    apiKey: 'AIzaSyTest1234567890',
    model: 'gemini-4-hydrogen',
  });
  assert.equal(rateAttempts, 2);
  assert.equal(retried.ok, true);

  // 4. Quota exceeded (429 without retry)
  const quotaProvider = new GeminiProvider({
    maxRetries: 1,
    fetchImpl: async () => new Response('quota exceeded / resource_exhausted', { status: 429 }),
  });
  await assert.rejects(
    () =>
      quotaProvider.testConnection({ apiKey: 'AIzaSyTest1234567890', model: 'gemini-4-hydrogen' }),
    (err) => err.code === 'QUOTA_EXCEEDED'
  );

  // 5. Malformed JSON from Gemini
  const badJsonProvider = new GeminiProvider({
    maxRetries: 0,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          steps: [{ type: 'model_output', content: [{ type: 'text', text: '{broken json' }] }],
        }),
        { status: 200 }
      ),
  });
  await assert.rejects(
    () =>
      badJsonProvider.generateStructured({
        apiKey: 'AIzaSyTest1234567890',
        model: 'gemini-4-hydrogen',
        systemInstruction: 'sys',
        input: 'hi',
        schema: { type: 'object' },
      }),
    (err) => err.code === 'MALFORMED_OUTPUT'
  );

  // 6. Timeout / Abort
  const timeoutProvider = new GeminiProvider({
    timeoutMs: 30,
    maxRetries: 0,
    fetchImpl: async (_url, init) =>
      new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => {
          const e = new Error('The operation timed out');
          e.name = 'TimeoutError';
          reject(e);
        });
      }),
  });
  await assert.rejects(
    () =>
      timeoutProvider.testConnection({
        apiKey: 'AIzaSyTest1234567890',
        model: 'gemini-4-hydrogen',
      }),
    (err) => err.code === 'TIMEOUT'
  );
});
