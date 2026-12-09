import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_GEMINI_MODEL, LIMITS, SUPPORTED_MODEL_IDS } from '../../shared/constants.mjs';

function clampInt(raw, fallback, min, max) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Loads key=value pairs from a local .env file if present without overriding existing process.env.
 */
export function loadDotEnv(cwd = process.cwd()) {
  const envPath = path.join(cwd, '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore unreadable .env; runtime falls back to process.env and defaults.
  }
}

export function loadConfig(env = process.env) {
  const rawModel = String(env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  const defaultModel = isValidGeminiModelId(rawModel) ? rawModel : DEFAULT_GEMINI_MODEL;

  const allowedOrigins = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    host: String(env.HOST || (env.RENDER ? '0.0.0.0' : '127.0.0.1')).trim(),
    port: clampInt(env.PORT, 3000, 1, 65535),
    serverApiKey: String(env.GEMINI_API_KEY || '').trim(),
    defaultModel,
    supportedModels: SUPPORTED_MODEL_IDS,
    maxAgentIterations: clampInt(
      env.MAX_AGENT_ITERATIONS,
      LIMITS.DEFAULT_MAX_ITERATIONS,
      LIMITS.MAX_ITERATIONS_MIN,
      LIMITS.MAX_ITERATIONS_MAX
    ),
    aiTimeoutMs: clampInt(env.AI_TIMEOUT_MS, 45000, 5000, 120000),
    allowedOrigins,
    trustProxy: String(env.TRUST_PROXY || '').toLowerCase() === 'true' || Boolean(env.RENDER),
    rateLimitWindowMs: clampInt(env.RATE_LIMIT_WINDOW_MS, 60000, 5000, 600000),
    rateLimitMaxRequests: clampInt(env.RATE_LIMIT_MAX_REQUESTS, 60, 5, 1000),
    rateLimitAiMaxRequests: clampInt(env.RATE_LIMIT_AI_MAX_REQUESTS, 20, 2, 500),
    maxConcurrentAiRuns: clampInt(env.MAX_CONCURRENT_AI_RUNS, 6, 1, 50),
  };
}

export function isValidGeminiModelId(model) {
  if (typeof model !== 'string') return false;
  const trimmed = model.trim();
  if (SUPPORTED_MODEL_IDS.includes(trimmed)) return true;
  return /^gemini-[a-zA-Z0-9._-]{2,64}$/.test(trimmed);
}
