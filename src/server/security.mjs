const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Redacts API keys and bearer tokens from strings so secrets never leak to logs or clients.
 */
export function redactSecrets(input, extraSecrets = []) {
  let out = String(input ?? '');
  for (const secret of extraSecrets) {
    if (typeof secret === 'string' && secret.trim().length >= 6) {
      out = out.split(secret.trim()).join('[REDACTED_KEY]');
    }
  }
  out = out.replace(/AIza[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]');
  out = out.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  return out;
}

export function stripDangerousKeys(value, depth = 0) {
  if (depth > 16 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeys(item, depth + 1));
  }
  const cleanObj = {};
  for (const [k, v] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(k)) continue;
    cleanObj[k] = stripDangerousKeys(v, depth + 1);
  }
  return cleanObj;
}

export function safeJsonParse(rawText) {
  const parsed = JSON.parse(rawText);
  return stripDangerousKeys(parsed);
}

export async function readJsonBody(req, maxBytes) {
  let byteLength = 0;
  const chunks = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    byteLength += buf.length;
    if (byteLength > maxBytes) {
      const err = new Error(`Request payload exceeds ${maxBytes} bytes limit.`);
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) {
    const err = new Error('Request body must not be empty.');
    err.statusCode = 400;
    throw err;
  }
  try {
    const data = safeJsonParse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      const err = new Error('Request JSON body must be an object.');
      err.statusCode = 400;
      throw err;
    }
    return data;
  } catch (err) {
    if (err.statusCode) throw err;
    const parseErr = new Error('Invalid JSON payload.');
    parseErr.statusCode = 400;
    throw parseErr;
  }
}

export function applySecurityHeaders(req, res, options = {}) {
  const isApi = Boolean(options.isApi);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Vary', 'Origin, Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');

  const fwdProto = options.trustProxy
    ? String(req.headers['x-forwarded-proto'] || '')
        .split(',')[0]
        .trim()
        .toLowerCase()
    : '';
  if (req.socket?.encrypted || fwdProto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  if (!isApi) {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'",
      ].join('; ')
    );
  }
}

export function applyCors(req, res, allowedOrigins = []) {
  const origin = req.headers.origin;
  if (!origin) return true;

  // Always allow same-origin requests matching Host header
  const host = req.headers.host;
  const sameOriginHttp = host ? [`http://${host}`, `https://${host}`] : [];
  if (sameOriginHttp.includes(origin) || allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Gemini-Key');
    res.setHeader('Access-Control-Max-Age', '600');
    return true;
  }

  return false;
}

export function isFetchMetadataAllowed(req) {
  const site = req.headers['sec-fetch-site'];
  if (!site) return true; // Non-browser clients / curl / tests
  return site === 'same-origin' || site === 'same-site' || site === 'none';
}

export function getClientIp(req, trustProxy = false) {
  if (trustProxy) {
    // Prefer Cloudflare/Render single-IP True-Client-IP header, else leftmost X-Forwarded-For entry
    const trueClient = req.headers['true-client-ip'];
    const fwd = req.headers['x-forwarded-for'];
    const raw =
      typeof trueClient === 'string' && trueClient.trim()
        ? trueClient.trim()
        : typeof fwd === 'string' && fwd.trim()
          ? fwd.split(',')[0].trim()
          : '';
    const cleaned = raw.replace(/[^a-zA-Z0-9.:_-]/g, '').slice(0, 64);
    if (cleaned) return cleaned;
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function createRateLimiter({ windowMs, maxRequests, maxAiRequests }) {
  const buckets = new Map();

  function prune(now) {
    if (buckets.size < 2000) return;
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= now) buckets.delete(key);
    }
  }

  return function checkLimit(ip, isAiRoute = false) {
    const now = Date.now();
    prune(now);
    const bucketKey = `${ip}:${isAiRoute ? 'ai' : 'std'}`;
    const limit = isAiRoute ? maxAiRequests : maxRequests;

    let entry = buckets.get(bucketKey);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(bucketKey, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, limit - entry.count);
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    return {
      allowed: entry.count <= limit,
      limit,
      remaining,
      retryAfterSec,
    };
  };
}

export function createConcurrencyLimiter(maxConcurrent) {
  let active = 0;
  return {
    acquire() {
      if (active >= maxConcurrent) return null;
      active += 1;
      let released = false;
      return () => {
        if (!released) {
          released = true;
          active = Math.max(0, active - 1);
        }
      };
    },
    getActiveCount() {
      return active;
    },
  };
}
