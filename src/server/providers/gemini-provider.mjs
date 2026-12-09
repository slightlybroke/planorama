import { DEFAULT_GEMINI_MODEL } from '../../../shared/constants.mjs';
import { redactSecrets, safeJsonParse } from '../security.mjs';
import { AIProvider, ProviderError } from './ai-provider.mjs';

const GEMINI_INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1/interactions';

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ProviderError('Request was cancelled.', { code: 'CANCELLED', status: 499 }));
      return;
    }
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ProviderError('Request was cancelled.', { code: 'CANCELLED', status: 499 }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function extractTextFromInteraction(payload) {
  if (!payload || typeof payload !== 'object') return '';
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text;
  }
  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  const texts = [];
  for (const step of steps) {
    if (step?.type !== 'model_output') continue;
    const content = Array.isArray(step.content) ? step.content : [];
    for (const part of content) {
      if (part?.type === 'text' && typeof part.text === 'string') {
        texts.push(part.text);
      }
    }
  }
  return texts.join('');
}

function extractUsage(payload) {
  const u = payload?.usage;
  if (!u || typeof u !== 'object') return null;
  return {
    inputTokens: Number(u.total_input_tokens ?? u.initial_input_tokens ?? 0) || 0,
    outputTokens: Number(u.total_output_tokens ?? 0) || 0,
    thoughtTokens: Number(u.total_thought_tokens ?? 0) || 0,
    totalTokens: Number(u.total_tokens ?? 0) || 0,
  };
}

function stripJsonFence(text) {
  const trimmed = String(text ?? '').trim();
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fence ? fence[1].trim() : trimmed;
}

function classifyHttpError(status, bodyText, apiKey, retryAfterHeader) {
  const safeBody = redactSecrets(bodyText, [apiKey]);
  const low = safeBody.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    low.includes('api_key_invalid') ||
    low.includes('api key not valid')
  ) {
    return new ProviderError(
      'Gemini rejected the API key. Check that your key is active and permitted for the Gemini API.',
      { code: 'INVALID_KEY', status: 401, retryable: false }
    );
  }
  if (status === 404 || (status === 400 && low.includes('model'))) {
    return new ProviderError(
      'Selected Gemini model was not found or is unavailable for your API key.',
      { code: 'BAD_REQUEST', status: 400, retryable: false }
    );
  }
  if (status === 429) {
    const isQuota = /quota|exceeded|billing|resource_exhausted/.test(low) && !/rate/.test(low);
    const retrySec = Number(retryAfterHeader);
    const retryAfterMs =
      Number.isFinite(retrySec) && retrySec > 0 ? Math.min(retrySec * 1000, 10000) : 1200;
    return new ProviderError(
      isQuota
        ? 'Gemini quota exceeded for this API key or project. Check billing and usage limits in Google AI Studio.'
        : 'Gemini rate limit reached. Please wait a moment and retry.',
      {
        code: isQuota ? 'QUOTA_EXCEEDED' : 'RATE_LIMITED',
        status: 429,
        retryable: !isQuota,
        retryAfterMs,
      }
    );
  }
  if (status >= 500) {
    return new ProviderError(`Gemini service is temporarily unavailable (HTTP ${status}).`, {
      code: 'UNAVAILABLE',
      status: 503,
      retryable: true,
      retryAfterMs: 1000,
    });
  }
  return new ProviderError(
    `Gemini request failed (HTTP ${status}). Check your model and request input.`,
    { code: 'BAD_REQUEST', status: 400, retryable: false }
  );
}

/**
 * Google Gemini Interactions API (`POST /v1/interactions`) provider.
 */
export class GeminiProvider extends AIProvider {
  constructor({ fetchImpl = globalThis.fetch, timeoutMs = 45000, maxRetries = 2 } = {}) {
    super('gemini');
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
  }

  async _invoke({ apiKey, model, body, signal }) {
    if (!apiKey || typeof apiKey !== 'string') {
      throw new ProviderError('A Gemini API key is required for Gemini mode.', {
        code: 'INVALID_KEY',
        status: 401,
      });
    }

    let lastErr = null;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const timeoutController = new AbortController();
      const timeoutTimer = setTimeout(() => {
        const timeoutErr = new Error('Gemini request timed out. Please try again.');
        timeoutErr.name = 'TimeoutError';
        timeoutController.abort(timeoutErr);
      }, this.timeoutMs);
      const combinedSignal = signal
        ? AbortSignal.any([signal, timeoutController.signal])
        : timeoutController.signal;

      try {
        const res = await this.fetch(GEMINI_INTERACTIONS_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({ ...body, model: model || DEFAULT_GEMINI_MODEL, store: false }),
          signal: combinedSignal,
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          const retryAfter = res.headers?.get?.('retry-after');
          const mapped = classifyHttpError(res.status, errText, apiKey, retryAfter);
          if (mapped.retryable && attempt < this.maxRetries) {
            const backoff = mapped.retryAfterMs + Math.round(Math.random() * 250) + attempt * 600;
            await delay(backoff, signal);
            continue;
          }
          throw mapped;
        }

        const payload = await res.json();
        if (
          payload?.status === 'failed' ||
          (Array.isArray(payload?.errors) && payload.errors.length)
        ) {
          const msg = redactSecrets(payload.errors?.[0]?.message || 'Gemini interaction failed.', [
            apiKey,
          ]);
          throw new ProviderError(msg, { code: 'PROVIDER_ERROR', status: 502 });
        }
        return payload;
      } catch (err) {
        if (err instanceof ProviderError) {
          lastErr = err;
          throw err;
        }
        if (signal?.aborted) {
          throw new ProviderError('Request cancelled by user.', { code: 'CANCELLED', status: 499 });
        }
        if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
          lastErr = new ProviderError('Gemini request timed out. Please try again.', {
            code: 'TIMEOUT',
            status: 504,
            retryable: true,
            retryAfterMs: 800,
          });
        } else {
          lastErr = new ProviderError(
            redactSecrets(err?.message || 'Unable to reach Gemini API.', [apiKey]),
            { code: 'UNAVAILABLE', status: 503, retryable: true, retryAfterMs: 800 }
          );
        }
        if (lastErr.retryable && attempt < this.maxRetries) {
          await delay(lastErr.retryAfterMs + attempt * 500, signal);
          continue;
        }
        throw lastErr;
      } finally {
        clearTimeout(timeoutTimer);
      }
    }
    throw (
      lastErr ||
      new ProviderError('Gemini request failed.', { code: 'PROVIDER_ERROR', status: 502 })
    );
  }

  async testConnection({ apiKey, model, signal }) {
    const start = Date.now();
    const payload = await this._invoke({
      apiKey,
      model,
      signal,
      body: {
        system_instruction: 'Return JSON {"ok": true}.',
        input: 'Connection check.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: { ok: { type: 'boolean' } },
            required: ['ok'],
          },
        },
        generation_config: {
          max_output_tokens: 64,
        },
      },
    });
    return {
      ok: true,
      model: payload.model || model || DEFAULT_GEMINI_MODEL,
      latencyMs: Date.now() - start,
      usage: extractUsage(payload),
    };
  }

  async generateStructured({
    apiKey,
    model,
    systemInstruction,
    input,
    schema,
    maxOutputTokens = 4096,
    signal,
  }) {
    const start = Date.now();
    const payload = await this._invoke({
      apiKey,
      model,
      signal,
      body: {
        system_instruction: systemInstruction,
        input: typeof input === 'string' ? input : JSON.stringify(input),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        generation_config: {
          max_output_tokens: maxOutputTokens,
        },
      },
    });

    const rawText = stripJsonFence(extractTextFromInteraction(payload));
    if (!rawText) {
      throw new ProviderError('Gemini returned an empty response.', {
        code: 'MALFORMED_OUTPUT',
        status: 502,
      });
    }

    let data;
    try {
      data = safeJsonParse(rawText);
    } catch {
      throw new ProviderError('Gemini returned invalid JSON that failed schema parsing.', {
        code: 'MALFORMED_OUTPUT',
        status: 502,
      });
    }

    return {
      data,
      usage: extractUsage(payload),
      durationMs: Date.now() - start,
      interactionId: payload.id || '',
      model: payload.model || model || DEFAULT_GEMINI_MODEL,
    };
  }
}
