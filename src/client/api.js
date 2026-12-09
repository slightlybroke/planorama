/**
 * Client API adapter supporting AbortController cancellation, NDJSON streaming,
 * and explicit failure codes (never silently switching Gemini failures to Demo mode).
 */

export class ApiClientError extends Error {
  constructor(message, { code = 'REQUEST_FAILED', status = 400 } = {}) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
  }
}

function buildHeaders(mode, apiKey) {
  const headers = { 'Content-Type': 'application/json' };
  if (mode === 'gemini' && apiKey && apiKey.trim()) {
    headers['X-Gemini-Key'] = apiKey.trim();
  }
  return headers;
}

async function parseErrorResponse(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const msg = body?.error || `Request failed with HTTP ${res.status}.`;
  const code =
    body?.code ||
    (res.status === 401 ? 'INVALID_KEY' : res.status === 429 ? 'RATE_LIMITED' : 'REQUEST_FAILED');
  return new ApiClientError(msg, { code, status: res.status });
}

export async function fetchConfig() {
  const res = await fetch('/api/config', { cache: 'no-store' });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function testGeminiConnection({ apiKey, model, signal }) {
  const res = await fetch('/api/test-connection', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey?.trim() ? { 'X-Gemini-Key': apiKey.trim() } : {}),
    },
    body: JSON.stringify({ model }),
    signal,
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function sendIntakeTurn({
  mode,
  apiKey,
  model,
  text,
  event,
  today,
  timezone,
  signal,
}) {
  const res = await fetch('/api/intake', {
    method: 'POST',
    headers: buildHeaders(mode, apiKey),
    body: JSON.stringify({ mode, model, text, event, today, timezone }),
    signal,
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function streamPlanGeneration({
  mode,
  apiKey,
  model,
  event,
  today,
  maxIterations,
  signal,
  onTrace,
  onResult,
}) {
  const res = await fetch('/api/plan', {
    method: 'POST',
    headers: buildHeaders(mode, apiKey),
    body: JSON.stringify({ mode, model, event, today, maxIterations }),
    signal,
  });
  if (!res.ok) throw await parseErrorResponse(res);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult = null;

  const consumeLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const msg = JSON.parse(trimmed);
    if (msg.type === 'error' || msg.error) {
      throw new ApiClientError(msg.error || 'Agent execution failed.', {
        code: msg.code || 'PLAN_ERROR',
        status: 502,
      });
    }
    if (msg.type === 'trace' && msg.entry) {
      onTrace?.(msg.entry);
    } else if (msg.type === 'result' && msg.payload) {
      finalResult = msg.payload;
      onResult?.(msg.payload);
    }
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      if (buffer.trim()) consumeLine(buffer);
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    let newlineIdx;
    while ((newlineIdx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newlineIdx);
      buffer = buffer.slice(newlineIdx + 1);
      consumeLine(line);
    }
  }

  if (!finalResult) {
    throw new ApiClientError('Planning stream ended without returning a result.', {
      code: 'INCOMPLETE_STREAM',
      status: 502,
    });
  }
  return finalResult;
}

export async function requestPlanRefinement({
  mode,
  apiKey,
  model,
  event,
  plan,
  instruction,
  today,
  signal,
}) {
  const res = await fetch('/api/refine', {
    method: 'POST',
    headers: buildHeaders(mode, apiKey),
    body: JSON.stringify({ mode, model, event, plan, instruction, today }),
    signal,
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json();
}

export async function downloadPlaybookPdf({ event, plan, aiFindings, mode, edited, signal }) {
  const res = await fetch('/api/pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event, plan, aiFindings, mode, edited }),
    signal,
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.blob();
}
