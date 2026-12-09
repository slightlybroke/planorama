/**
 * Shared constants, bounds, and model definitions used by both server and client.
 */

export const SUPPORTED_MODELS = Object.freeze([
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Recommended)',
    description: 'Fast, balanced Gemini 4 model for multi-agent planning and structured outputs.',
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon',
    description: 'Efficient frontier reasoning for detailed schedule and budget balancing.',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    description: 'High-capability Gemini 4 reasoning with rapid completion.',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    description: 'Deepest frontier reasoning for complex multi-constraint event audits.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Lowest-latency, cost-efficient model for quick intake and drafts.',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'Gemini 3.8 balanced Flash model.',
  },
]);

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

export const SUPPORTED_MODEL_IDS = Object.freeze(SUPPORTED_MODELS.map((m) => m.id));

export const REQUIRED_FIELDS = Object.freeze(['type', 'date', 'budget', 'guests']);

export const OPTIONAL_FIELDS = Object.freeze([
  'name',
  'location',
  'durationHours',
  'venuePreference',
  'audienceType',
  'dietaryNeeds',
  'accessibilityNeeds',
  'equipmentNeeds',
  'specialInstructions',
  'priorities',
]);

export const FIELD_STATES = Object.freeze({
  MISSING: 'missing',
  AMBIGUOUS: 'ambiguous',
  INVALID: 'invalid',
  VALID: 'valid',
  CONFIRMED: 'confirmed',
});

export const BUDGET_CATEGORIES = Object.freeze([
  'Venue & Facilities',
  'Food & Beverages',
  'Equipment & AV',
  'Staffing & Operations',
  'Marketing & Guest Kit',
  'Safety & Permits',
  'Contingency',
]);

export const CHECKLIST_PHASES = Object.freeze([
  { id: 'before', label: 'Before the event' },
  { id: 'event_day', label: 'Event day' },
  { id: 'after', label: 'After the event' },
]);

export const SEVERITIES = Object.freeze({
  BLOCKING: 'blocking',
  WARNING: 'warning',
  INFO: 'info',
});

export const LIMITS = Object.freeze({
  MIN_BUDGET_INR: 100,
  MAX_BUDGET_INR: 1_000_000_000,
  MIN_GUESTS: 1,
  MAX_GUESTS: 100_000,
  MIN_DURATION_HOURS: 1,
  MAX_DURATION_HOURS: 240,
  MAX_ITERATIONS_MIN: 1,
  MAX_ITERATIONS_MAX: 5,
  DEFAULT_MAX_ITERATIONS: 3,
  MAX_TYPE_LENGTH: 120,
  MAX_SHORT_TEXT_LENGTH: 240,
  MAX_LONG_TEXT_LENGTH: 1500,
  MAX_CHAT_INPUT_LENGTH: 4000,
  MAX_REFINEMENT_LENGTH: 1000,
  MAX_API_KEY_LENGTH: 512,
  MAX_JSON_BODY_BYTES: 350_000,
  MAX_PLAN_ITEMS_PER_SECTION: 80,
});
