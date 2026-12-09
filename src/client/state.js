import { DEFAULT_GEMINI_MODEL, LIMITS } from '../../shared/constants.mjs';
import { cleanEventBrief, getLocalTodayISO } from '../../shared/event-schema.mjs';
import { normalizePlan } from '../../shared/plan-schema.mjs';

export const STORAGE_KEY_V3 = 'planorama.events.v3';
export const LEGACY_KEYS = ['planorama.events.v2', 'planorama.events.v1'];
export const PREFS_KEY = 'planorama.prefs.v1';
export const SCHEMA_VERSION = 3;

export function createId(prefix = 'evt') {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createFreshEventRecord(overrides = {}) {
  const now = Date.now();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: createId('evt'),
    event: cleanEventBrief(overrides.event || {}, { today: getLocalTodayISO() }),
    chat:
      Array.isArray(overrides.chat) && overrides.chat.length
        ? overrides.chat
        : [
            {
              role: 'assistant',
              text: 'Tell me about the event you are planning — include the event type, date, total budget in INR, and expected guest count (or fill in the brief fields directly).',
            },
          ],
    blueprint: overrides.blueprint || null,
    trace: Array.isArray(overrides.trace) ? overrides.trace : [],
    plan: overrides.plan ? normalizePlan(overrides.plan, { preserveRawArithmetic: true }) : null,
    aiFindings: Array.isArray(overrides.aiFindings) ? overrides.aiFindings : [],
    reviewSummary: typeof overrides.reviewSummary === 'string' ? overrides.reviewSummary : '',
    approved: Boolean(overrides.approved),
    mode: typeof overrides.mode === 'string' ? overrides.mode : '',
    model: typeof overrides.model === 'string' ? overrides.model : '',
    usage: overrides.usage || null,
    edited: Boolean(overrides.edited),
    updatedAt: overrides.updatedAt || now,
    createdAt: overrides.createdAt || now,
  };
}

const SECRET_KEY_RE =
  /^(api[-_]?key|gemini[-_]?api[-_]?key|gemini[-_]?key|x-gemini-key|secret|auth[-_]?token|access[-_]?token|authorization|password)$/i;
const DANGEROUS_KEY_RE = /^(__proto__|constructor|prototype)$/;

function stripSensitiveFields(value, depth = 0) {
  if (depth > 10 || value == null) return value;
  if (typeof value === 'string') {
    return value
      .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripSensitiveFields(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (DANGEROUS_KEY_RE.test(k) || SECRET_KEY_RE.test(k)) continue;
      clean[k] = stripSensitiveFields(v, depth + 1);
    }
    return clean;
  }
  return value;
}

/**
 * Migrates v1/v2/v3 record shapes safely, stripping unexpected secret fields/patterns.
 */
export function migrateEventRecord(rawInput) {
  if (!rawInput || typeof rawInput !== 'object') return null;
  const raw = stripSensitiveFields(rawInput);

  const event = cleanEventBrief(
    {
      ...(raw.event || {}),
      briefConfirmed:
        raw.event?.briefConfirmed !== undefined ? raw.event.briefConfirmed : Boolean(raw.plan),
    },
    { today: getLocalTodayISO() }
  );

  let plan = null;
  if (raw.plan && typeof raw.plan === 'object') {
    try {
      plan = normalizePlan(raw.plan, { preserveRawArithmetic: true });
    } catch {
      plan = null;
    }
  }

  // Convert v2 string issues/audit arrays into v3 structured aiFindings when migrating
  let aiFindings = [];
  if (Array.isArray(raw.aiFindings)) {
    aiFindings = raw.aiFindings.filter((x) => x && typeof x === 'object');
  } else if (Array.isArray(raw.issues)) {
    aiFindings = raw.issues
      .filter((x) => typeof x === 'string' && x.trim())
      .map((msg, i) => ({
        id: `migrated-issue-${i + 1}`,
        severity: 'blocking',
        section: 'general',
        evidence: '',
        explanation: msg,
        recommendedCorrection: 'Review and update the plan.',
        blocksApproval: true,
        source: 'migrated',
      }));
  }

  const chat = Array.isArray(raw.chat)
    ? raw.chat
        .filter((m) => m && typeof m.text === 'string')
        .slice(-40)
        .map((m) => ({
          role: m.role === 'user' ? 'user' : 'assistant',
          text: m.text.slice(0, 4000),
        }))
    : [];

  const trace = Array.isArray(raw.trace)
    ? raw.trace.filter((t) => t && typeof t === 'object').slice(0, 60)
    : [];

  return createFreshEventRecord({
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createId('evt'),
    event,
    chat,
    blueprint: raw.blueprint || null,
    trace,
    plan,
    aiFindings,
    reviewSummary: typeof raw.reviewSummary === 'string' ? raw.reviewSummary : '',
    approved:
      typeof raw.approved === 'boolean'
        ? raw.approved
        : Boolean(plan && !aiFindings.length && !raw.edited),
    mode: typeof raw.mode === 'string' ? raw.mode : '',
    model: typeof raw.model === 'string' ? raw.model : '',
    usage: raw.usage || null,
    edited: Boolean(raw.edited),
    updatedAt: Number(raw.updatedAt || raw.updated || Date.now()),
    createdAt: Number(raw.createdAt || raw.updated || Date.now()),
  });
}

export function loadStorageState(storage = globalThis.localStorage) {
  try {
    if (!storage) {
      const fallback = createFreshEventRecord();
      return { events: [fallback], activeId: fallback.id, status: 'memory-only' };
    }

    const rawV3 = storage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      const parsed = JSON.parse(rawV3);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.events)
          ? parsed.events
          : [];
      const migrated = list.map(migrateEventRecord).filter(Boolean);
      if (migrated.length) {
        const activeId =
          typeof parsed?.activeId === 'string' && migrated.some((e) => e.id === parsed.activeId)
            ? parsed.activeId
            : migrated[0].id;
        return { events: migrated, activeId, status: 'saved' };
      }
    }

    // Migrate from v2 or v1 if present
    for (const legacyKey of LEGACY_KEYS) {
      const rawLegacy = storage.getItem(legacyKey);
      if (!rawLegacy) continue;
      const parsedLegacy = JSON.parse(rawLegacy);
      if (Array.isArray(parsedLegacy) && parsedLegacy.length) {
        const migrated = parsedLegacy.map(migrateEventRecord).filter(Boolean);
        if (migrated.length) {
          return { events: migrated, activeId: migrated[0].id, status: 'migrated' };
        }
      }
    }

    const fresh = createFreshEventRecord();
    return { events: [fresh], activeId: fresh.id, status: 'saved' };
  } catch {
    const fresh = createFreshEventRecord();
    return { events: [fresh], activeId: fresh.id, status: 'corrupted-recovered' };
  }
}

export function saveStorageState(events, activeId, storage = globalThis.localStorage) {
  if (!storage) return { ok: false, status: 'memory-only' };
  const payload = {
    schemaVersion: SCHEMA_VERSION,
    activeId,
    updatedAt: Date.now(),
    events,
  };
  try {
    storage.setItem(STORAGE_KEY_V3, JSON.stringify(payload));
    return { ok: true, status: 'saved' };
  } catch (err) {
    if (err?.name === 'QuotaExceededError' || err?.code === 22) {
      return { ok: false, status: 'quota-exceeded' };
    }
    return { ok: false, status: 'memory-only' };
  }
}

export function loadPreferences(storage = globalThis.localStorage) {
  const defaults = {
    voiceLang: 'en-IN',
    speakReplies: false,
    maxIterations: LIMITS.DEFAULT_MAX_ITERATIONS,
    preferredModel: DEFAULT_GEMINI_MODEL,
  };
  try {
    if (!storage) return defaults;
    const raw = storage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      voiceLang: typeof parsed.voiceLang === 'string' ? parsed.voiceLang : defaults.voiceLang,
      speakReplies: Boolean(parsed.speakReplies),
      maxIterations:
        Number.isInteger(parsed.maxIterations) &&
        parsed.maxIterations >= LIMITS.MAX_ITERATIONS_MIN &&
        parsed.maxIterations <= LIMITS.MAX_ITERATIONS_MAX
          ? parsed.maxIterations
          : defaults.maxIterations,
      preferredModel:
        typeof parsed.preferredModel === 'string' && parsed.preferredModel
          ? parsed.preferredModel
          : defaults.preferredModel,
    };
  } catch {
    return defaults;
  }
}

export function savePreferences(prefs, storage = globalThis.localStorage) {
  try {
    if (!storage) return;
    // Never persist API keys in preferences
    const safe = {
      voiceLang: prefs.voiceLang || 'en-IN',
      speakReplies: Boolean(prefs.speakReplies),
      maxIterations: Number(prefs.maxIterations) || LIMITS.DEFAULT_MAX_ITERATIONS,
      preferredModel: prefs.preferredModel || DEFAULT_GEMINI_MODEL,
    };
    storage.setItem(PREFS_KEY, JSON.stringify(safe));
  } catch {
    // Non-fatal if storage unavailable
  }
}

export function exportEventsBackupJson(events, activeId) {
  const safeEvents = (Array.isArray(events) ? events : []).map(migrateEventRecord).filter(Boolean);
  return JSON.stringify(
    {
      product: 'Planorama',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      activeId,
      events: safeEvents,
    },
    null,
    2
  );
}

export function parseAndValidateBackupJson(jsonText) {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    throw new Error('Selected file is empty.');
  }
  if (jsonText.length > 2_000_000) {
    throw new Error('Backup file exceeds 2 MB safety limit.');
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }
  const rawList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.events)
      ? parsed.events
      : null;
  if (!rawList || !rawList.length) {
    throw new Error('Backup JSON does not contain any valid event records.');
  }
  const imported = rawList.slice(0, 50).map(migrateEventRecord).filter(Boolean);
  if (!imported.length) {
    throw new Error('No importable Planorama events were found in this file.');
  }
  return imported;
}

export function createDebouncedSaver(fn, delayMs = 250) {
  let timer = null;
  return {
    schedule(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn(...args);
      }, delayMs);
    },
    flush(...args) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      fn(...args);
    },
  };
}
