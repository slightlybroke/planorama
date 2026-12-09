import { FIELD_STATES, LIMITS, REQUIRED_FIELDS } from '../../../shared/constants.mjs';
import {
  cleanEventBrief,
  getLocalTodayISO,
  isValidCalendarDate,
} from '../../../shared/event-schema.mjs';
import { buildIntakeFollowUp, deterministicIntakeTurn } from '../../../shared/intake-parser.mjs';
import { ProviderError } from '../providers/ai-provider.mjs';
import { INTAKE_SCHEMA, INTAKE_SYSTEM_PROMPT, wrapUntrustedData } from './prompts.mjs';

export async function runIntakeTurn({
  mode,
  apiKey,
  model,
  provider,
  text,
  currentEvent = {},
  today,
  timezone = '',
  signal,
}) {
  if (typeof text !== 'string' || !text.trim()) {
    const err = new Error('Please enter or speak your event details first.');
    err.statusCode = 400;
    throw err;
  }
  if (text.length > LIMITS.MAX_CHAT_INPUT_LENGTH) {
    const err = new Error(
      `Message exceeds maximum length of ${LIMITS.MAX_CHAT_INPUT_LENGTH} characters.`
    );
    err.statusCode = 400;
    throw err;
  }

  const todayISO = isValidCalendarDate(today) ? today : getLocalTodayISO();

  if (mode !== 'gemini') {
    const res = deterministicIntakeTurn(text, currentEvent, { today: todayISO });
    return {
      ...res,
      mode: 'demo',
      usage: null,
      durationMs: 0,
    };
  }

  if (!apiKey) {
    throw new ProviderError(
      'Gemini mode requires an API key or server-configured GEMINI_API_KEY.',
      {
        code: 'INVALID_KEY',
        status: 401,
      }
    );
  }

  const cleanedCurrent = cleanEventBrief(currentEvent, { today: todayISO });
  const follow = buildIntakeFollowUp(cleanedCurrent, { today: todayISO });

  const result = await provider.generateStructured({
    apiKey,
    model,
    systemInstruction: INTAKE_SYSTEM_PROMPT,
    schema: INTAKE_SCHEMA,
    maxOutputTokens: 1024,
    signal,
    input: wrapUntrustedData({
      today: todayISO,
      timezone: String(timezone || '').slice(0, 80),
      currentEvent: cleanedCurrent,
      currentQuestion: follow.question,
      latestUserReply: text.trim(),
    }),
  });

  const extracted = result.data || {};
  const assessments = extracted.fieldAssessments || {};
  const merged = {
    ...cleanedCurrent,
    fieldStates: { ...cleanedCurrent.fieldStates },
    briefConfirmed: false,
  };

  for (const field of REQUIRED_FIELDS) {
    const assessment = assessments[field];
    const val = extracted[field];

    if (
      assessment?.status === FIELD_STATES.INVALID ||
      assessment?.status === FIELD_STATES.AMBIGUOUS
    ) {
      merged[field] = '';
      merged.fieldStates[field] = {
        status: assessment.status,
        reason: String(assessment.reason || '').slice(0, 220),
        raw: text.trim().slice(0, 100),
        candidates: Array.isArray(assessment.candidates)
          ? assessment.candidates.map((c) => String(c)).slice(0, 4)
          : [],
      };
      continue;
    }

    if (field === 'type' && typeof val === 'string' && val.trim()) {
      merged.type = val.trim();
      merged.fieldStates.type = { status: FIELD_STATES.VALID, reason: '', raw: '', candidates: [] };
    } else if (field === 'date' && typeof val === 'string' && val.trim()) {
      merged.date = val.trim();
      merged.fieldStates.date = { status: FIELD_STATES.VALID, reason: '', raw: '', candidates: [] };
    } else if (
      (field === 'budget' || field === 'guests') &&
      Number.isFinite(Number(val)) &&
      Number(val) > 0
    ) {
      merged[field] = Math.round(Number(val));
      merged.fieldStates[field] = {
        status: FIELD_STATES.VALID,
        reason: '',
        raw: '',
        candidates: [],
      };
    }
  }

  for (const optField of [
    'name',
    'location',
    'venuePreference',
    'audienceType',
    'dietaryNeeds',
    'accessibilityNeeds',
    'equipmentNeeds',
    'specialInstructions',
  ]) {
    if (typeof extracted[optField] === 'string' && extracted[optField].trim()) {
      merged[optField] = extracted[optField].trim();
    }
  }
  if (typeof extracted.durationHours === 'number' && extracted.durationHours > 0) {
    merged.durationHours = extracted.durationHours;
  }
  if (Array.isArray(extracted.priorities) && extracted.priorities.length) {
    merged.priorities = extracted.priorities;
  }

  // Enforce deterministic calendar, past-date, and numerical bounds regardless of model output
  const normalized = cleanEventBrief(merged, { today: todayISO });
  const nextFollow = buildIntakeFollowUp(normalized, { today: todayISO });

  return {
    event: normalized,
    ...nextFollow,
    mode: 'gemini',
    model: result.model,
    usage: result.usage,
    durationMs: result.durationMs,
  };
}
