import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMITS, SUPPORTED_MODELS } from '../../shared/constants.mjs';
import { cleanEventBrief, isBriefReadyForGeneration } from '../../shared/event-schema.mjs';
import { normalizePlan } from '../../shared/plan-schema.mjs';
import { validatePlan } from '../../shared/validation.mjs';
import { runIntakeTurn } from './agents/intake-service.mjs';
import { orchestratePlanning, refineExistingPlan } from './agents/orchestrator.mjs';
import { isValidGeminiModelId } from './config.mjs';
import { generatePlaybookPdf } from './pdf/playbook-pdf.mjs';
import { ProviderError } from './providers/ai-provider.mjs';
import {
  applyCors,
  applySecurityHeaders,
  createConcurrencyLimiter,
  createRateLimiter,
  getClientIp,
  isFetchMetadataAllowed,
  readJsonBody,
  redactSecrets,
} from './security.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.svg', 'image/svg+xml; charset=utf-8'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
]);

function sendJson(res, payload, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function resolveStaticFile(pathname) {
  let cleanPath = pathname;
  if (cleanPath === '/' || cleanPath === '/index.html') {
    cleanPath = '/public/index.html';
  } else if (cleanPath === '/manifest.webmanifest') {
    cleanPath = '/public/manifest.webmanifest';
  } else if (cleanPath.startsWith('/assets/') || cleanPath.startsWith('/styles/')) {
    cleanPath = '/public' + cleanPath;
  } else if (cleanPath.startsWith('/shared/') || cleanPath.startsWith('/src/client/')) {
    // Allowed isomorphic/client modules
  } else {
    return null;
  }

  const normalized = path.posix.normalize(cleanPath);
  if (normalized.includes('..')) return null;

  const allowedPrefix =
    normalized.startsWith('/public/') ||
    normalized.startsWith('/shared/') ||
    normalized.startsWith('/src/client/');
  if (!allowedPrefix) return null;

  const absPath = path.resolve(ROOT_DIR, normalized.slice(1));
  if (!absPath.startsWith(ROOT_DIR)) return null;
  const ext = path.extname(absPath).toLowerCase();
  if (!MIME_TYPES.has(ext)) return null;
  return { absPath, contentType: MIME_TYPES.get(ext) };
}

function resolveApiKey(req, config) {
  const headerKey = String(req.headers['x-gemini-key'] || '').trim();
  if (headerKey.length > LIMITS.MAX_API_KEY_LENGTH) {
    const err = new Error('Provided API key header exceeds maximum allowed length.');
    err.statusCode = 400;
    throw err;
  }
  return headerKey || config.serverApiKey || '';
}

function resolveModel(rawModel, config) {
  const m = typeof rawModel === 'string' && rawModel.trim() ? rawModel.trim() : config.defaultModel;
  if (!isValidGeminiModelId(m)) {
    const err = new Error('Invalid Gemini model identifier.');
    err.statusCode = 400;
    throw err;
  }
  return m;
}

export function createRequestHandler({ config, provider }) {
  const checkRateLimit = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMaxRequests,
    maxAiRequests: config.rateLimitAiMaxRequests,
  });
  const aiConcurrency = createConcurrencyLimiter(config.maxConcurrentAiRuns);
  const startTime = Date.now();

  return async function handleRequest(req, res) {
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;
    const isApi = pathname.startsWith('/api/');

    applySecurityHeaders(req, res, { isApi, trustProxy: config.trustProxy });

    if (isApi) {
      const corsOk = applyCors(req, res, config.allowedOrigins);
      if (!corsOk) {
        return sendJson(res, { error: 'Origin not allowed.' }, 403);
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
      }
      if (!isFetchMetadataAllowed(req)) {
        return sendJson(res, { error: 'Cross-site API requests are blocked.' }, 403);
      }
    }

    // Static assets (GET / HEAD)
    if ((req.method === 'GET' || req.method === 'HEAD') && !isApi) {
      const target = resolveStaticFile(pathname);
      if (!target) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not found');
      }
      try {
        const bytes = await readFile(target.absPath);
        res.writeHead(200, {
          'Content-Type': target.contentType,
          'Cache-Control': target.contentType.startsWith('text/html')
            ? 'no-cache'
            : 'public, max-age=300',
        });
        return req.method === 'HEAD' ? res.end() : res.end(bytes);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not found');
      }
    }

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, {
        status: 'ok',
        service: 'planorama',
        version: '3.0.0',
        uptimeSec: Math.round((Date.now() - startTime) / 1000),
        defaultModel: config.defaultModel,
        serverKeyConfigured: Boolean(config.serverApiKey),
      });
    }

    if (pathname === '/api/config' && req.method === 'GET') {
      return sendJson(res, {
        defaultModel: config.defaultModel,
        supportedModels: SUPPORTED_MODELS,
        serverKey: Boolean(config.serverApiKey),
        maxIterationsDefault: config.maxAgentIterations,
        maxIterationsMin: LIMITS.MAX_ITERATIONS_MIN,
        maxIterationsMax: LIMITS.MAX_ITERATIONS_MAX,
      });
    }

    if (!isApi) {
      return sendJson(res, { error: 'Not found' }, 404);
    }

    if (req.method !== 'POST') {
      return sendJson(res, { error: 'Method not allowed' }, 405);
    }

    const clientIp = getClientIp(req, config.trustProxy);
    const isAiEndpoint = [
      '/api/test-connection',
      '/api/intake',
      '/api/plan',
      '/api/refine',
    ].includes(pathname);
    const rate = checkRateLimit(clientIp, isAiEndpoint);
    res.setHeader('X-RateLimit-Limit', String(rate.limit));
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      return sendJson(
        res,
        { error: `Rate limit exceeded. Retry in ${rate.retryAfterSec}s.`, code: 'RATE_LIMITED' },
        429
      );
    }

    let providedHeaderKey = '';
    try {
      providedHeaderKey = String(req.headers['x-gemini-key'] || '').trim();
      const body = await readJsonBody(req, LIMITS.MAX_JSON_BODY_BYTES);
      const mode = body.mode === 'gemini' ? 'gemini' : 'demo';

      if (pathname === '/api/validate') {
        const event = cleanEventBrief(body.event || {}, { today: body.today });
        const plan = normalizePlan(body.plan || {}, { preserveRawArithmetic: true });
        const validation = validatePlan(plan, event, {
          today: body.today,
          edited: Boolean(body.edited),
          aiIssues: Array.isArray(body.aiFindings) ? body.aiFindings : [],
        });
        return sendJson(res, { event, plan, validation });
      }

      if (pathname === '/api/pdf') {
        if (
          !body.plan ||
          typeof body.plan !== 'object' ||
          (!body.plan.budget?.length && !body.plan.schedule?.length && !body.plan.checklist?.length)
        ) {
          return sendJson(
            res,
            { error: 'No exportable plan provided.', code: 'MISSING_PLAN' },
            400
          );
        }
        const bytes = generatePlaybookPdf({
          event: body.event || {},
          plan: body.plan || {},
          aiFindings: Array.isArray(body.aiFindings) ? body.aiFindings : [],
          mode,
          edited: Boolean(body.edited),
        });
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="planorama-event-playbook.pdf"',
          'Cache-Control': 'no-store',
        });
        return res.end(bytes);
      }

      const model = resolveModel(body.model, config);
      const apiKey =
        mode === 'gemini' || pathname === '/api/test-connection' ? resolveApiKey(req, config) : '';

      const controller = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) controller.abort();
      };
      req.on('close', onClose);

      try {
        if (pathname === '/api/test-connection') {
          if (!apiKey) {
            return sendJson(
              res,
              { error: 'Enter a Gemini API key to test connection.', code: 'INVALID_KEY' },
              400
            );
          }
          const result = await provider.testConnection({
            apiKey,
            model,
            signal: controller.signal,
          });
          return sendJson(res, result);
        }

        if (pathname === '/api/intake') {
          const result = await runIntakeTurn({
            mode,
            apiKey,
            model,
            provider,
            text: body.text,
            currentEvent: body.event || {},
            today: body.today,
            timezone: body.timezone,
            signal: controller.signal,
          });
          return sendJson(res, result);
        }

        if (pathname === '/api/refine') {
          const release = mode === 'gemini' ? aiConcurrency.acquire() : () => {};
          if (!release) {
            return sendJson(
              res,
              { error: 'Too many active AI requests. Please retry shortly.', code: 'BUSY' },
              503
            );
          }
          try {
            const result = await refineExistingPlan({
              mode,
              apiKey,
              model,
              provider,
              rawEvent: body.event || {},
              rawPlan: body.plan || {},
              instruction: body.instruction,
              today: body.today,
              signal: controller.signal,
            });
            return sendJson(res, result);
          } finally {
            release();
          }
        }

        if (pathname === '/api/plan') {
          const checkedEvent = cleanEventBrief(body.event || {}, { today: body.today });
          if (!isBriefReadyForGeneration(checkedEvent, { today: body.today })) {
            return sendJson(
              res,
              {
                error:
                  'Cannot generate plan: all four required fields (type, future date, budget, guests) must be valid and confirmed in the event brief.',
                code: 'INVALID_BRIEF',
              },
              400
            );
          }
          if (mode === 'gemini' && !apiKey) {
            return sendJson(
              res,
              {
                error: 'Gemini mode requires an API key or server-configured GEMINI_API_KEY.',
                code: 'INVALID_KEY',
              },
              401
            );
          }

          const release = mode === 'gemini' ? aiConcurrency.acquire() : () => {};
          if (!release) {
            return sendJson(
              res,
              {
                error: 'Server is handling maximum concurrent AI requests. Please retry shortly.',
                code: 'BUSY',
              },
              503
            );
          }

          try {
            const maxIterations = body.maxIterations ?? config.maxAgentIterations;
            res.writeHead(200, {
              'Content-Type': 'application/x-ndjson; charset=utf-8',
              'Cache-Control': 'no-store',
              'X-Accel-Buffering': 'no',
            });

            await orchestratePlanning({
              mode,
              apiKey,
              model,
              provider,
              rawEvent: checkedEvent,
              today: body.today,
              maxIterations,
              signal: controller.signal,
              onEvent(ev) {
                if (!res.writableEnded) {
                  res.write(JSON.stringify(ev) + '\n');
                }
              },
            });
            if (!res.writableEnded) res.end();
            return;
          } catch (streamErr) {
            const safeMsg = redactSecrets(streamErr?.message || 'Planning failed.', [
              apiKey,
              providedHeaderKey,
            ]);
            const code = streamErr instanceof ProviderError ? streamErr.code : 'PLAN_ERROR';
            if (res.headersSent) {
              if (!res.writableEnded) {
                res.end(JSON.stringify({ type: 'error', error: safeMsg, code }) + '\n');
              }
              return;
            }
            throw streamErr;
          } finally {
            release();
          }
        }

        return sendJson(res, { error: 'Not found' }, 404);
      } finally {
        req.off('close', onClose);
      }
    } catch (err) {
      const safeMsg = redactSecrets(err?.message || 'Request failed.', [
        providedHeaderKey,
        config.serverApiKey,
      ]);
      const status = err?.statusCode || (err instanceof ProviderError ? err.status : 400);
      const code = err instanceof ProviderError ? err.code : 'BAD_REQUEST';
      if (status === 499) {
        if (!res.writableEnded) res.end();
        return;
      }
      if (!res.headersSent) {
        return sendJson(
          res,
          { error: safeMsg, code },
          status >= 400 && status <= 599 ? status : 400
        );
      }
      if (!res.writableEnded) {
        res.end(JSON.stringify({ type: 'error', error: safeMsg, code }) + '\n');
      }
    }
  };
}
