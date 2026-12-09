import { FIELD_STATES, LIMITS } from './constants.mjs';
import {
  cleanEventBrief,
  FIELD_QUESTIONS,
  getIncompleteFieldDetails,
  getLocalTodayISO,
  isPastDate,
  isValidCalendarDate,
} from './event-schema.mjs';

const UNITS = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const SCALES = {
  hundred: 100,
  thousand: 1000,
  k: 1000,
  lakh: 100_000,
  lakhs: 100_000,
  lac: 100_000,
  lacs: 100_000,
  crore: 10_000_000,
  crores: 10_000_000,
  cr: 10_000_000,
};

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const SHORT_MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/**
 * Parses English number words & Indian scale expressions (e.g. "one hundred fifty",
 * "eighty thousand", "2.5 lakh", "one point five crore", "75k") into an integer.
 */
export function parseSpokenNumber(phrase) {
  if (typeof phrase !== 'string') return null;
  const cleaned = phrase
    .toLowerCase()
    .replace(/,/g, '')
    .replace(/[₹]/g, '')
    .replace(/\b(and|rupees|inr|rs\.?|about|around|roughly|approximately)\b/g, ' ')
    .replace(/([a-z])-([a-z])/g, '$1 $2')
    .trim();

  if (!cleaned) return null;

  // Handle "2.5 lakh" / "1.25 crore" / "80k" / "150" / "-12"
  const decimalScaleMatch = cleaned.match(
    /^(-?\d+(?:\.\d+)?)\s*(hundred|thousand|k|lakhs?|lacs?|crores?|cr)?$/
  );
  if (decimalScaleMatch) {
    const base = Number(decimalScaleMatch[1]);
    const scale = decimalScaleMatch[2] ? SCALES[decimalScaleMatch[2]] || 1 : 1;
    if (Number.isFinite(base)) return Math.round(base * scale);
  }

  // Handle "two point five lakh"
  const spokenDecimalMatch = cleaned.match(
    /^([a-z]+)\s+point\s+([a-z]+)\s*(hundred|thousand|k|lakhs?|lacs?|crores?|cr)?$/
  );
  if (
    spokenDecimalMatch &&
    UNITS[spokenDecimalMatch[1]] != null &&
    UNITS[spokenDecimalMatch[2]] != null
  ) {
    const base = Number(`${UNITS[spokenDecimalMatch[1]]}.${UNITS[spokenDecimalMatch[2]]}`);
    const scale = spokenDecimalMatch[3] ? SCALES[spokenDecimalMatch[3]] || 1 : 1;
    return Math.round(base * scale);
  }

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;

  let total = 0;
  let current = 0;
  let sawToken = false;

  for (const token of tokens) {
    if (/^\d+(?:\.\d+)?$/.test(token)) {
      current += Number(token);
      sawToken = true;
    } else if (token in UNITS) {
      current += UNITS[token];
      sawToken = true;
    } else if (token in TENS) {
      current += TENS[token];
      sawToken = true;
    } else if (token === 'hundred') {
      current = (current || 1) * 100;
      sawToken = true;
    } else if (token in SCALES) {
      const mult = SCALES[token];
      total += (current || 1) * mult;
      current = 0;
      sawToken = true;
    } else {
      return null;
    }
  }

  return sawToken ? Math.round(total + current) : null;
}

function addDaysISO(baseISO, deltaDays) {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function addMonthsISO(baseISO, deltaMonths) {
  const [y, m, d] = baseISO.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + deltaMonths, d));
  return target.toISOString().slice(0, 10);
}

function extractDateAssessment(text, todayISO) {
  const trimmed = text.trim();
  const low = trimmed.toLowerCase();

  // Check explicit YYYY-MM-DD
  const isoMatch = trimmed.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    const candidate = isoMatch[1];
    if (!isValidCalendarDate(candidate)) {
      return {
        status: FIELD_STATES.INVALID,
        reason: `"${candidate}" is not a real calendar date.`,
        raw: candidate,
      };
    }
    if (isPastDate(candidate, todayISO)) {
      return {
        status: FIELD_STATES.INVALID,
        reason: `${candidate} is in the past (today is ${todayISO}).`,
        raw: candidate,
      };
    }
    return { status: FIELD_STATES.VALID, value: candidate };
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (m <= 12 && d <= 31) {
      const candidate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (!isValidCalendarDate(candidate)) {
        return {
          status: FIELD_STATES.INVALID,
          reason: `"${dmyMatch[0]}" is not a valid date.`,
          raw: dmyMatch[0],
        };
      }
      if (isPastDate(candidate, todayISO)) {
        return {
          status: FIELD_STATES.INVALID,
          reason: `${candidate} is in the past (today is ${todayISO}).`,
          raw: candidate,
        };
      }
      return { status: FIELD_STATES.VALID, value: candidate };
    }
  }

  // Month name with day & year: "15th January 2027" or "January 15, 2027"
  const monthPattern = `(?:${MONTHS.join('|')}|${SHORT_MONTHS.join('|')})`;
  const dmyWord = trimmed.match(
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthPattern})\\s+(\\d{4})\\b`, 'i')
  );
  const mdyWord = trimmed.match(
    new RegExp(`\\b(${monthPattern})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'i')
  );

  if (dmyWord || mdyWord) {
    const dayStr = dmyWord ? dmyWord[1] : mdyWord[2];
    const monStr = (dmyWord ? dmyWord[2] : mdyWord[1]).toLowerCase();
    const yearStr = dmyWord ? dmyWord[3] : mdyWord[3];
    const mIdx =
      MONTHS.indexOf(monStr) >= 0 ? MONTHS.indexOf(monStr) : SHORT_MONTHS.indexOf(monStr);
    const candidate = `${yearStr}-${String(mIdx + 1).padStart(2, '0')}-${String(dayStr).padStart(2, '0')}`;
    if (!isValidCalendarDate(candidate)) {
      return {
        status: FIELD_STATES.INVALID,
        reason: `"${(dmyWord || mdyWord)[0]}" is not a valid calendar date.`,
        raw: (dmyWord || mdyWord)[0],
      };
    }
    if (isPastDate(candidate, todayISO)) {
      return {
        status: FIELD_STATES.INVALID,
        reason: `${candidate} is in the past (today is ${todayISO}).`,
        raw: candidate,
      };
    }
    return { status: FIELD_STATES.VALID, value: candidate };
  }

  // Month & day without year: ambiguous if could be this year or next, or resolve carefully?
  // Prompt requires flagging ambiguous date expressions for confirmation!
  const monthDayNoYear = trimmed.match(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthPattern})\\b|\\b(${monthPattern})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`,
      'i'
    )
  );
  if (monthDayNoYear) {
    const dayNum = Number(monthDayNoYear[1] || monthDayNoYear[4]);
    const monStr = (monthDayNoYear[2] || monthDayNoYear[3]).toLowerCase();
    const mIdx =
      MONTHS.indexOf(monStr) >= 0 ? MONTHS.indexOf(monStr) : SHORT_MONTHS.indexOf(monStr);
    const currentYear = Number(todayISO.slice(0, 4));
    const thisYearCandidate = `${currentYear}-${String(mIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const nextYearCandidate = `${currentYear + 1}-${String(mIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const resolved =
      isValidCalendarDate(thisYearCandidate) && !isPastDate(thisYearCandidate, todayISO)
        ? thisYearCandidate
        : isValidCalendarDate(nextYearCandidate)
          ? nextYearCandidate
          : null;
    if (!resolved) {
      return {
        status: FIELD_STATES.INVALID,
        reason: `"${monthDayNoYear[0]}" is not a valid date.`,
        raw: monthDayNoYear[0],
      };
    }
    return {
      status: FIELD_STATES.AMBIGUOUS,
      reason: `Year not specified for "${monthDayNoYear[0]}". Did you mean ${resolved}?`,
      raw: monthDayNoYear[0],
      candidates: [resolved],
    };
  }

  // Unambiguous relative dates
  if (/\bday after tomorrow\b/.test(low)) {
    return { status: FIELD_STATES.VALID, value: addDaysISO(todayISO, 2) };
  }
  if (/\btomorrow\b/.test(low)) {
    return { status: FIELD_STATES.VALID, value: addDaysISO(todayISO, 1) };
  }
  if (/\btoday\b/.test(low)) {
    return { status: FIELD_STATES.VALID, value: todayISO };
  }
  const inDaysMatch = low.match(
    /\bin\s+(\d+|one|two|three|four|five|six|seven|ten|fourteen|fifteen|thirty)\s+(days?|weeks?|months?)\b/
  );
  if (inDaysMatch) {
    const qty = parseSpokenNumber(inDaysMatch[1]);
    if (qty && qty > 0) {
      const unit = inDaysMatch[2];
      if (unit.startsWith('day'))
        return { status: FIELD_STATES.VALID, value: addDaysISO(todayISO, qty) };
      if (unit.startsWith('week'))
        return { status: FIELD_STATES.VALID, value: addDaysISO(todayISO, qty * 7) };
      if (unit.startsWith('month'))
        return { status: FIELD_STATES.VALID, value: addMonthsISO(todayISO, qty) };
    }
  }

  // Ambiguous expressions like "next weekend", "this weekend", "next month", "sometime in March", "Monday or Tuesday"
  if (
    /\b(this weekend|next weekend|next month|early next|late next|end of month|sometime|tentative|maybe|not sure|or\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/.test(
      low
    )
  ) {
    const candidates = [];
    if (/weekend/.test(low)) {
      const [y, m, d] = todayISO.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const satOffset = ((6 - dow + 7) % 7) + (/next/.test(low) ? 7 : 0);
      const sat = addDaysISO(todayISO, satOffset === 0 ? 7 : satOffset);
      const sun = addDaysISO(sat, 1);
      candidates.push(sat, sun);
    }
    return {
      status: FIELD_STATES.AMBIGUOUS,
      reason: `Date expression "${trimmed.slice(0, 60)}" is ambiguous. Please confirm an exact YYYY-MM-DD date.`,
      raw: trimmed.slice(0, 60),
      candidates,
    };
  }

  // "next Friday" / "this Saturday"
  const weekdayMatch = low.match(new RegExp(`\\b(this|next)\\s+(${WEEKDAYS.join('|')})\\b`));
  if (weekdayMatch) {
    const targetDow = WEEKDAYS.indexOf(weekdayMatch[2]);
    const [y, m, d] = todayISO.split('-').map(Number);
    const todayDow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    let delta = (targetDow - todayDow + 7) % 7;
    if (delta === 0) delta = 7;
    const thisOne = addDaysISO(todayISO, delta);
    const nextOne = addDaysISO(todayISO, delta + 7);
    if (weekdayMatch[1] === 'this') {
      return { status: FIELD_STATES.VALID, value: thisOne };
    }
    return {
      status: FIELD_STATES.AMBIGUOUS,
      reason: `"${weekdayMatch[0]}" could mean ${thisOne} or ${nextOne}. Please confirm the exact date.`,
      raw: weekdayMatch[0],
      candidates: [thisOne, nextOne],
    };
  }

  // Bare month name
  const bareMonth = low.match(new RegExp(`\\b(?:in|during|for)\\s+(${MONTHS.join('|')})\\b`));
  if (bareMonth) {
    return {
      status: FIELD_STATES.AMBIGUOUS,
      reason: `Month "${bareMonth[1]}" does not specify a day. Please share an exact date.`,
      raw: bareMonth[0],
      candidates: [],
    };
  }

  return null;
}

const EVENT_TYPE_REGEX =
  /\b(college (?:tech )?hackathon|college (?:tech )?fest|tech fest|hackathon|birthday(?: party)?|anniversary(?: party)?|wedding(?: reception)?|engagement|workshop|conference|seminar|symposium|concert|music festival|meetup|product launch|corporate (?:offsite|event|retreat)|charity gala|fundraiser|webinar|festival|exhibition|graduation party|farewell party)\b/i;

function extractEventType(text, nextMissing) {
  const trimmed = text.trim();
  const match = trimmed.match(EVENT_TYPE_REGEX);
  if (match) {
    const raw = match[0].trim();
    return { status: FIELD_STATES.VALID, value: raw[0].toUpperCase() + raw.slice(1) };
  }

  if (
    nextMissing === 'type' &&
    trimmed.length >= 3 &&
    trimmed.length <= 80 &&
    !/\d/.test(trimmed) &&
    !/\b(?:rupees|inr|rs\.?|budget|guests?|people|students?|attendees?|participants?|tomorrow|today|weekend|next|this)\b/i.test(
      trimmed
    ) &&
    !/^\s*(?:hello|hi|hey|not sure|maybe|idk|unknown|help)\s*$/i.test(trimmed)
  ) {
    return {
      status: FIELD_STATES.VALID,
      value: trimmed[0].toUpperCase() + trimmed.slice(1),
    };
  }

  return null;
}

function extractBudgetAssessment(text, nextMissing) {
  const low = text.toLowerCase();
  const numberPhrase =
    '(?:-?\\d[\\d,.]*\\s*(?:hundred|thousand|k|lakhs?|lacs?|crores?|cr)?|(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\\s-]+(?:one|two|three|four|five|six|seven|eight|nine|hundred|thousand|lakhs?|lacs?|crores?)){0,4}(?:\\s+point\\s+[a-z]+\\s*(?:hundred|thousand|lakhs?|lacs?|crores?))?)';

  // Range / uncertainty like "50k or 80k" or "50k to 80k"
  const rangeMatch = low.match(
    new RegExp(
      `(?:budget|rs\\.?|inr|₹)[^\\d\\n]{0,16}(${numberPhrase})\\s*(?:or|to|-)\\s*(${numberPhrase})`,
      'i'
    )
  );
  if (
    rangeMatch &&
    parseSpokenNumber(rangeMatch[1]) !== null &&
    parseSpokenNumber(rangeMatch[2]) !== null
  ) {
    const a = parseSpokenNumber(rangeMatch[1]);
    const b = parseSpokenNumber(rangeMatch[2]);
    if (a !== b) {
      return {
        status: FIELD_STATES.AMBIGUOUS,
        reason: `Budget range (${rangeMatch[1].trim()} to ${rangeMatch[2].trim()}) is ambiguous. Please pick one target budget.`,
        raw: rangeMatch[0].trim(),
        candidates: [String(a), String(b)],
      };
    }
  }

  const patterns = [
    new RegExp(
      `(?:₹|\\brs\\.?\\s*|\\binr\\s*|\\bbudget(?:\\s+of|\\s+is|\\s+around|\\s+about|\\s+to)?\\s*[:=]?\\s*)(${numberPhrase})`,
      'i'
    ),
    new RegExp(`(${numberPhrase})\\s*(?:rupees|inr|rs\\.?)\\b`, 'i'),
  ];

  for (const re of patterns) {
    const m = low.match(re);
    if (m) {
      const parsed = parseSpokenNumber(m[1]);
      if (parsed !== null) {
        if (parsed < LIMITS.MIN_BUDGET_INR || parsed > LIMITS.MAX_BUDGET_INR) {
          return {
            status: FIELD_STATES.INVALID,
            reason: `Budget must be between ₹${LIMITS.MIN_BUDGET_INR} and ₹${LIMITS.MAX_BUDGET_INR.toLocaleString('en-IN')}.`,
            raw: m[1].trim(),
          };
        }
        return { status: FIELD_STATES.VALID, value: parsed };
      }
    }
  }

  if (nextMissing === 'budget') {
    const direct = parseSpokenNumber(low);
    if (direct !== null) {
      if (direct < LIMITS.MIN_BUDGET_INR || direct > LIMITS.MAX_BUDGET_INR) {
        return {
          status: FIELD_STATES.INVALID,
          reason: `Budget must be at least ₹${LIMITS.MIN_BUDGET_INR}.`,
          raw: text.trim(),
        };
      }
      return { status: FIELD_STATES.VALID, value: direct };
    }
  }

  return null;
}

function extractGuestsAssessment(text, nextMissing) {
  const low = text.toLowerCase();
  const numPart =
    '(?:-?\\d[\\d,]*|(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\\s-]+(?:one|two|three|four|five|six|seven|eight|nine|hundred|thousand)){0,4})';

  const rangeMatch = low.match(
    new RegExp(
      `(${numPart})\\s*(?:or|to|-)\\s*(${numPart})\\s*(?:guests?|people|students?|attendees?|participants?|pax|folks)\\b`,
      'i'
    )
  );
  if (rangeMatch) {
    const a = parseSpokenNumber(rangeMatch[1]);
    const b = parseSpokenNumber(rangeMatch[2]);
    if (a !== null && b !== null && a !== b) {
      return {
        status: FIELD_STATES.AMBIGUOUS,
        reason: `Guest range (${a}–${b}) is ambiguous. Please confirm a single headcount target.`,
        raw: rangeMatch[0].trim(),
        candidates: [String(a), String(b)],
      };
    }
  }

  const m = low.match(
    new RegExp(
      `(${numPart})\\s*(?:guests?|people|students?|attendees?|participants?|members?|pax|folks)\\b`,
      'i'
    )
  );
  if (m) {
    const parsed = parseSpokenNumber(m[1]);
    if (parsed !== null) {
      if (parsed < LIMITS.MIN_GUESTS || parsed > LIMITS.MAX_GUESTS) {
        return {
          status: FIELD_STATES.INVALID,
          reason: `Guest count must be between ${LIMITS.MIN_GUESTS} and ${LIMITS.MAX_GUESTS.toLocaleString('en-IN')}.`,
          raw: m[1].trim(),
        };
      }
      return { status: FIELD_STATES.VALID, value: parsed };
    }
  }

  if (nextMissing === 'guests') {
    const direct = parseSpokenNumber(low);
    if (direct !== null) {
      if (direct < LIMITS.MIN_GUESTS || direct > LIMITS.MAX_GUESTS) {
        return {
          status: FIELD_STATES.INVALID,
          reason: `Guest count must be between ${LIMITS.MIN_GUESTS} and ${LIMITS.MAX_GUESTS.toLocaleString('en-IN')}.`,
          raw: text.trim(),
        };
      }
      return { status: FIELD_STATES.VALID, value: direct };
    }
  }

  return null;
}

function extractOptionalDetails(text) {
  const updates = {};
  const locMatch = text.match(
    /\b(?:in|at)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,2})(?=[\s,.]|$)/
  );
  if (locMatch && !MONTHS.includes(locMatch[1].toLowerCase())) {
    updates.location = locMatch[1].trim();
  }
  const durMatch = text.match(/\b(\d+(?:\.\d+)?)\s*[- ]?(?:hour|hours|hr|hrs)\b/i);
  if (durMatch) {
    const hours = Number(durMatch[1]);
    if (hours >= LIMITS.MIN_DURATION_HOURS && hours <= LIMITS.MAX_DURATION_HOURS) {
      updates.durationHours = hours;
    }
  }
  if (/\b(?:vegetarian|vegan|jain|halal|gluten[- ]free|non-veg)\b/i.test(text)) {
    const found = text.match(
      /\b(?:vegetarian|vegan|jain|halal|gluten[- ]free|non-veg)(?:\s+(?:and|with)\s+(?:vegetarian|vegan|jain|halal|gluten[- ]free|non-veg))*\b/i
    );
    if (found) updates.dietaryNeeds = found[0];
  }
  if (
    /\b(?:wheelchair|ramp|accessible|accessibility|sign language|quiet room|step-free)\b/i.test(
      text
    )
  ) {
    updates.accessibilityNeeds = text.trim().slice(0, LIMITS.MAX_SHORT_TEXT_LENGTH);
  }
  if (
    /\b(?:projector|microphone|mic|wi-?fi|sound system|pa system|stage|livestream|power backup)\b/i.test(
      text
    )
  ) {
    const eq = text.match(
      /\b(?:projector|microphone|mic|wi-?fi|sound system|pa system|stage|livestream|power backup)(?:\s*,\s*(?:projector|microphone|mic|wi-?fi|sound system|pa system|stage|livestream|power backup))*\b/gi
    );
    if (eq) updates.equipmentNeeds = [...new Set(eq)].join(', ');
  }
  return updates;
}

/**
 * Rule-based deterministic intake parser for Demo Mode (and fallback).
 * Updates extracted fields, detects ambiguous/invalid expressions, preserves valid fields
 * unless corrected, and generates the next follow-up question.
 */
export function deterministicIntakeTurn(text, currentEvent = {}, options = {}) {
  const todayISO = isValidCalendarDate(options.today) ? options.today : getLocalTodayISO();
  const base = cleanEventBrief(currentEvent, { today: todayISO });
  const incomplete = getIncompleteFieldDetails(base, { today: todayISO });
  const nextMissing = incomplete[0]?.field || null;

  const updated = {
    ...base,
    fieldStates: { ...base.fieldStates },
    briefConfirmed: false, // Any conversational edit requires fresh review/confirmation
  };

  const typeRes = extractEventType(text, nextMissing);
  if (typeRes) {
    updated.type = typeRes.value;
    updated.fieldStates.type = { status: FIELD_STATES.VALID, reason: '', raw: '', candidates: [] };
  }

  const dateRes = extractDateAssessment(text, todayISO);
  if (dateRes) {
    if (dateRes.status === FIELD_STATES.VALID) {
      updated.date = dateRes.value;
      updated.fieldStates.date = {
        status: FIELD_STATES.VALID,
        reason: '',
        raw: '',
        candidates: [],
      };
    } else {
      updated.date = '';
      updated.fieldStates.date = {
        status: dateRes.status,
        reason: dateRes.reason,
        raw: dateRes.raw || '',
        candidates: dateRes.candidates || [],
      };
    }
  }

  const budgetRes = extractBudgetAssessment(text, nextMissing);
  if (budgetRes) {
    if (budgetRes.status === FIELD_STATES.VALID) {
      updated.budget = budgetRes.value;
      updated.fieldStates.budget = {
        status: FIELD_STATES.VALID,
        reason: '',
        raw: '',
        candidates: [],
      };
    } else {
      updated.budget = '';
      updated.fieldStates.budget = {
        status: budgetRes.status,
        reason: budgetRes.reason,
        raw: budgetRes.raw || '',
        candidates: budgetRes.candidates || [],
      };
    }
  }

  const guestsRes = extractGuestsAssessment(text, nextMissing);
  if (guestsRes) {
    if (guestsRes.status === FIELD_STATES.VALID) {
      updated.guests = guestsRes.value;
      updated.fieldStates.guests = {
        status: FIELD_STATES.VALID,
        reason: '',
        raw: '',
        candidates: [],
      };
    } else {
      updated.guests = '';
      updated.fieldStates.guests = {
        status: guestsRes.status,
        reason: guestsRes.reason,
        raw: guestsRes.raw || '',
        candidates: guestsRes.candidates || [],
      };
    }
  }

  const opt = extractOptionalDetails(text);
  for (const [k, v] of Object.entries(opt)) {
    if (v && !updated[k]) updated[k] = v;
  }

  const normalized = cleanEventBrief(updated, { today: todayISO });
  const followUp = buildIntakeFollowUp(normalized, { today: todayISO });

  return {
    event: normalized,
    ...followUp,
  };
}

export function buildIntakeFollowUp(event, options = {}) {
  const details = getIncompleteFieldDetails(event, options);
  const prioritized =
    details.find((d) => d.status === FIELD_STATES.INVALID) ||
    details.find((d) => d.status === FIELD_STATES.AMBIGUOUS) ||
    details[0] ||
    null;

  let question =
    'All four required details are valid. Review the brief and confirm to unlock agent planning.';
  if (prioritized) {
    if (
      prioritized.status === FIELD_STATES.INVALID ||
      prioritized.status === FIELD_STATES.AMBIGUOUS
    ) {
      question = prioritized.reason || FIELD_QUESTIONS[prioritized.field];
    } else {
      question = FIELD_QUESTIONS[prioritized.field];
    }
  }

  return {
    missing: details.map((d) => d.field),
    incompleteDetails: details,
    question,
  };
}
