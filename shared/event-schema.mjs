import { FIELD_STATES, LIMITS, REQUIRED_FIELDS } from './constants.mjs';

export const FIELD_QUESTIONS = Object.freeze({
  type: 'What kind of event are you planning? (e.g., college hackathon, workshop, wedding reception, birthday)',
  date: 'What exact date will the event take place? Please share YYYY-MM-DD or a clear calendar date.',
  budget: 'What is your total budget in INR? (at least ₹100)',
  guests: 'How many guests are you expecting?',
});

export function getLocalTodayISO(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.getUTCFullYear() === y && utc.getUTCMonth() === m - 1 && utc.getUTCDate() === d;
}

export function isPastDate(dateStr, todayStr = getLocalTodayISO()) {
  if (!isValidCalendarDate(dateStr) || !isValidCalendarDate(todayStr)) return false;
  return dateStr < todayStr;
}

export function daysUntilDate(dateStr, todayStr = getLocalTodayISO()) {
  if (!isValidCalendarDate(dateStr) || !isValidCalendarDate(todayStr)) return null;
  const [y1, m1, d1] = todayStr.split('-').map(Number);
  const [y2, m2, d2] = dateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

function sanitizeText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizePriorities(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeText(String(item ?? ''), 80))
      .filter(Boolean)
      .slice(0, 8);
  }
  if (typeof value === 'string') {
    return value
      .split(/[,;\n]/)
      .map((item) => sanitizeText(item, 80))
      .filter(Boolean)
      .slice(0, 8);
  }
  return [];
}

function sanitizeFieldState(entry, hasValidValue, confirmed) {
  const validStatuses = new Set(Object.values(FIELD_STATES));
  const rawStatus = entry && validStatuses.has(entry.status) ? entry.status : null;

  if (rawStatus === FIELD_STATES.INVALID || rawStatus === FIELD_STATES.AMBIGUOUS) {
    return {
      status: rawStatus,
      reason: sanitizeText(entry.reason || '', 220),
      raw: sanitizeText(entry.raw || '', 120),
      candidates: Array.isArray(entry.candidates)
        ? entry.candidates
            .map((c) => sanitizeText(String(c ?? ''), 80))
            .filter(Boolean)
            .slice(0, 4)
        : [],
    };
  }

  if (hasValidValue) {
    return {
      status:
        confirmed || rawStatus === FIELD_STATES.CONFIRMED
          ? FIELD_STATES.CONFIRMED
          : FIELD_STATES.VALID,
      reason: '',
      raw: '',
      candidates: [],
    };
  }

  return {
    status: FIELD_STATES.MISSING,
    reason: '',
    raw: '',
    candidates: [],
  };
}

/**
 * Normalizes and validates an event brief object, preserving explicit field states
 * (`missing`, `ambiguous`, `invalid`, `valid`, `confirmed`).
 */
export function cleanEventBrief(raw = {}, options = {}) {
  const today = isValidCalendarDate(options.today) ? options.today : getLocalTodayISO();
  const prevStates =
    raw && typeof raw.fieldStates === 'object' && raw.fieldStates ? raw.fieldStates : {};

  const type = sanitizeText(raw.type, LIMITS.MAX_TYPE_LENGTH);
  const rawDate = typeof raw.date === 'string' ? raw.date.trim() : '';
  let date = '';
  let dateStateOverride = null;

  if (rawDate) {
    if (!isValidCalendarDate(rawDate)) {
      dateStateOverride = {
        status: FIELD_STATES.INVALID,
        reason: `"${sanitizeText(rawDate, 40)}" is not a valid calendar date.`,
        raw: sanitizeText(rawDate, 40),
      };
    } else if (isPastDate(rawDate, today)) {
      dateStateOverride = {
        status: FIELD_STATES.INVALID,
        reason: `Date ${rawDate} is in the past (today is ${today}).`,
        raw: rawDate,
      };
    } else {
      date = rawDate;
    }
  } else if (
    prevStates.date &&
    (prevStates.date.status === FIELD_STATES.AMBIGUOUS ||
      prevStates.date.status === FIELD_STATES.INVALID)
  ) {
    dateStateOverride = prevStates.date;
  }

  let budget = '';
  let budgetStateOverride = null;
  if (raw.budget !== '' && raw.budget !== null && raw.budget !== undefined) {
    const parsedBudget = Number(raw.budget);
    if (
      Number.isFinite(parsedBudget) &&
      Number.isInteger(parsedBudget) &&
      parsedBudget >= LIMITS.MIN_BUDGET_INR &&
      parsedBudget <= LIMITS.MAX_BUDGET_INR
    ) {
      budget = parsedBudget;
    } else {
      budgetStateOverride = {
        status: FIELD_STATES.INVALID,
        reason:
          parsedBudget <= 0 || !Number.isFinite(parsedBudget)
            ? `Budget must be at least ₹${LIMITS.MIN_BUDGET_INR}.`
            : `Budget must be a whole INR amount between ₹${LIMITS.MIN_BUDGET_INR} and ₹${LIMITS.MAX_BUDGET_INR.toLocaleString('en-IN')}.`,
        raw: sanitizeText(String(raw.budget), 40),
      };
    }
  } else if (
    prevStates.budget &&
    (prevStates.budget.status === FIELD_STATES.AMBIGUOUS ||
      prevStates.budget.status === FIELD_STATES.INVALID)
  ) {
    budgetStateOverride = prevStates.budget;
  }

  let guests = '';
  let guestsStateOverride = null;
  if (raw.guests !== '' && raw.guests !== null && raw.guests !== undefined) {
    const parsedGuests = Number(raw.guests);
    if (
      Number.isFinite(parsedGuests) &&
      Number.isInteger(parsedGuests) &&
      parsedGuests >= LIMITS.MIN_GUESTS &&
      parsedGuests <= LIMITS.MAX_GUESTS
    ) {
      guests = parsedGuests;
    } else {
      guestsStateOverride = {
        status: FIELD_STATES.INVALID,
        reason: `Guest count must be a whole number between ${LIMITS.MIN_GUESTS} and ${LIMITS.MAX_GUESTS.toLocaleString('en-IN')}.`,
        raw: sanitizeText(String(raw.guests), 40),
      };
    }
  } else if (
    prevStates.guests &&
    (prevStates.guests.status === FIELD_STATES.AMBIGUOUS ||
      prevStates.guests.status === FIELD_STATES.INVALID)
  ) {
    guestsStateOverride = prevStates.guests;
  }

  let durationHours = '';
  if (raw.durationHours !== '' && raw.durationHours !== null && raw.durationHours !== undefined) {
    const d = Number(raw.durationHours);
    if (Number.isFinite(d) && d >= LIMITS.MIN_DURATION_HOURS && d <= LIMITS.MAX_DURATION_HOURS) {
      durationHours = Math.round(d * 10) / 10;
    }
  }

  const allFourValid = Boolean(type && date && budget !== '' && guests !== '');
  const briefConfirmed = allFourValid && Boolean(raw.briefConfirmed);

  const fieldStates = {
    type: sanitizeFieldState(prevStates.type, Boolean(type), briefConfirmed),
    date: sanitizeFieldState(dateStateOverride || prevStates.date, Boolean(date), briefConfirmed),
    budget: sanitizeFieldState(
      budgetStateOverride || prevStates.budget,
      budget !== '',
      briefConfirmed
    ),
    guests: sanitizeFieldState(
      guestsStateOverride || prevStates.guests,
      guests !== '',
      briefConfirmed
    ),
  };

  return {
    type,
    date,
    budget,
    guests,
    name: sanitizeText(raw.name, LIMITS.MAX_TYPE_LENGTH),
    location: sanitizeText(raw.location, LIMITS.MAX_TYPE_LENGTH),
    durationHours,
    venuePreference: sanitizeText(raw.venuePreference, LIMITS.MAX_TYPE_LENGTH),
    audienceType: sanitizeText(raw.audienceType, LIMITS.MAX_TYPE_LENGTH),
    dietaryNeeds: sanitizeText(raw.dietaryNeeds, LIMITS.MAX_SHORT_TEXT_LENGTH),
    accessibilityNeeds: sanitizeText(raw.accessibilityNeeds, LIMITS.MAX_SHORT_TEXT_LENGTH),
    equipmentNeeds: sanitizeText(raw.equipmentNeeds, LIMITS.MAX_SHORT_TEXT_LENGTH),
    specialInstructions: sanitizeText(
      raw.specialInstructions || raw.notes,
      LIMITS.MAX_LONG_TEXT_LENGTH
    ),
    notes: sanitizeText(raw.notes || raw.specialInstructions, LIMITS.MAX_LONG_TEXT_LENGTH),
    priorities: sanitizePriorities(raw.priorities),
    briefConfirmed,
    fieldStates,
  };
}

export function getMissingRequiredFields(event, options = {}) {
  const cleaned = cleanEventBrief(event, options);
  return REQUIRED_FIELDS.filter((field) => !cleaned[field]);
}

export function getIncompleteFieldDetails(event, options = {}) {
  const cleaned = cleanEventBrief(event, options);
  return REQUIRED_FIELDS.filter((field) => {
    const status = cleaned.fieldStates[field]?.status;
    return status !== FIELD_STATES.VALID && status !== FIELD_STATES.CONFIRMED;
  }).map((field) => ({
    field,
    ...cleaned.fieldStates[field],
  }));
}

export function isBriefReadyForGeneration(event, options = {}) {
  const cleaned = cleanEventBrief(event, options);
  const incomplete = getIncompleteFieldDetails(cleaned, options);
  return incomplete.length === 0 && cleaned.briefConfirmed === true;
}
