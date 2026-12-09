import { BUDGET_CATEGORIES, CHECKLIST_PHASES, LIMITS, SEVERITIES } from './constants.mjs';
import { computeLineTotalPaise, fromPaise, toPaise } from './money.mjs';

const VALID_PHASES = new Set(CHECKLIST_PHASES.map((p) => p.id));
const VALID_SEVERITIES = new Set(Object.values(SEVERITIES));
const VALID_SCHEDULE_KINDS = new Set(['setup', 'session', 'break', 'transition', 'cleanup']);
const VALID_PRIORITIES = new Set(['high', 'medium', 'low']);

function cleanStr(val, maxLen = LIMITS.MAX_SHORT_TEXT_LENGTH, fallback = '') {
  if (typeof val !== 'string') return fallback;
  return val
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function makeId(prefix, index, rawId) {
  const cleaned = cleanStr(String(rawId ?? ''), 48).replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || `${prefix}-${index + 1}`;
}

export function normalizeMastermindBlueprint(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Mastermind output must be a JSON object.');
  }

  const planningSteps = Array.isArray(raw.planningSteps)
    ? raw.planningSteps
        .filter((s) => s && typeof s === 'object')
        .slice(0, 20)
        .map((s, i) => ({
          id: makeId('step', i, s.id),
          step: cleanStr(s.step || s.title, 200),
          ownerRole: cleanStr(s.ownerRole || s.owner || 'Workhorse', 80),
          dependencyIds: Array.isArray(s.dependencyIds)
            ? s.dependencyIds
                .map((d) => cleanStr(String(d), 48))
                .filter(Boolean)
                .slice(0, 6)
            : [],
          deliverable: cleanStr(s.deliverable || '', 180),
        }))
        .filter((s) => s.step)
    : [];

  const budgetStrategy = Array.isArray(raw.budgetStrategy)
    ? raw.budgetStrategy
        .filter((b) => b && typeof b === 'object')
        .slice(0, 12)
        .map((b) => ({
          category: BUDGET_CATEGORIES.includes(b.category)
            ? b.category
            : cleanStr(b.category, 80) || 'Staffing & Operations',
          targetPercent: Number.isFinite(Number(b.targetPercent))
            ? Math.max(0, Math.min(100, Math.round(Number(b.targetPercent))))
            : 0,
          maxInr: Number.isFinite(Number(b.maxInr)) ? Math.max(0, Math.round(Number(b.maxInr))) : 0,
          rationale: cleanStr(b.rationale, 200),
        }))
    : [];

  const sw = raw.scheduleWindow && typeof raw.scheduleWindow === 'object' ? raw.scheduleWindow : {};
  const scheduleWindow = {
    startTime: /^\d{2}:\d{2}$/.test(sw.startTime || '') ? sw.startTime : '08:30',
    endTime: /^\d{2}:\d{2}$/.test(sw.endTime || '') ? sw.endTime : '18:00',
    setupMinutes: Number.isFinite(Number(sw.setupMinutes))
      ? Math.max(0, Math.round(Number(sw.setupMinutes)))
      : 60,
    cleanupMinutes: Number.isFinite(Number(sw.cleanupMinutes))
      ? Math.max(0, Math.round(Number(sw.cleanupMinutes)))
      : 45,
    transitionMinutes: Number.isFinite(Number(sw.transitionMinutes))
      ? Math.max(0, Math.round(Number(sw.transitionMinutes)))
      : 15,
  };

  const priorities = Array.isArray(raw.priorities)
    ? raw.priorities
        .map((x) => cleanStr(String(x), 180))
        .filter(Boolean)
        .slice(0, 10)
    : [];
  const constraints = Array.isArray(raw.constraints)
    ? raw.constraints
        .map((x) => cleanStr(String(x), 180))
        .filter(Boolean)
        .slice(0, 10)
    : [];
  const acceptanceCriteria = Array.isArray(raw.acceptanceCriteria)
    ? raw.acceptanceCriteria
        .map((x) => cleanStr(String(x), 200))
        .filter(Boolean)
        .slice(0, 10)
    : [];

  if (!planningSteps.length || !acceptanceCriteria.length) {
    throw new Error('Mastermind blueprint missing required planningSteps or acceptanceCriteria.');
  }

  return {
    summary:
      cleanStr(raw.summary, 400) || 'Decomposed event requirements and assigned planning tracks.',
    planningSteps,
    budgetStrategy,
    scheduleWindow,
    priorities,
    constraints,
    acceptanceCriteria,
  };
}

export function normalizePlan(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Plan output must be a JSON object.');
  }

  const maxItems = LIMITS.MAX_PLAN_ITEMS_PER_SECTION;
  const preserveRawArithmetic = Boolean(options.preserveRawArithmetic);

  const rawBudget = Array.isArray(raw.budget) ? raw.budget.slice(0, maxItems) : [];
  const budget = rawBudget
    .filter((item) => item && typeof item === 'object')
    .map((item, i) => {
      const qtyRaw =
        item.quantity === undefined || item.quantity === '' ? 1 : Number(item.quantity);
      const quantity = Number.isFinite(qtyRaw) ? qtyRaw : 1;
      const hasUnit = item.unitCost !== undefined && item.unitCost !== '';
      const unitCost = hasUnit ? Number(item.unitCost) : Number(item.amount ?? 0);
      const computedPaise = computeLineTotalPaise(quantity, unitCost);
      const rawAmount =
        item.amount !== undefined && item.amount !== ''
          ? Number(item.amount)
          : fromPaise(computedPaise);
      const amount = preserveRawArithmetic
        ? rawAmount
        : Number.isFinite(rawAmount)
          ? rawAmount
          : fromPaise(computedPaise);

      const category = BUDGET_CATEGORIES.includes(item.category)
        ? item.category
        : /contingenc|reserve|buffer/i.test(String(item.name || ''))
          ? 'Contingency'
          : 'Staffing & Operations';

      return {
        id: makeId('b', i, item.id),
        category,
        name: cleanStr(item.name, 160),
        quantity,
        unitCost: Number.isFinite(unitCost) ? unitCost : 0,
        amount: Number.isFinite(amount) ? amount : 0,
        status: item.status === 'confirmed' ? 'confirmed' : 'estimated',
        notes: cleanStr(item.notes, 240),
      };
    });

  const rawSchedule = Array.isArray(raw.schedule) ? raw.schedule.slice(0, maxItems) : [];
  const schedule = rawSchedule
    .filter((item) => item && typeof item === 'object')
    .map((item, i) => ({
      id: makeId('s', i, item.id),
      start: cleanStr(item.start, 10),
      end: cleanStr(item.end, 10),
      title: cleanStr(item.title, 160),
      description: cleanStr(item.description, 300),
      owner: cleanStr(item.owner || 'Organizer', 80),
      location: cleanStr(item.location || 'Main Venue', 100),
      kind: VALID_SCHEDULE_KINDS.has(item.kind) ? item.kind : 'session',
    }));

  const rawChecklist = Array.isArray(raw.checklist) ? raw.checklist.slice(0, maxItems) : [];
  const checklist = rawChecklist
    .filter((item) => item && typeof item === 'object')
    .map((item, i) => ({
      id: makeId('c', i, item.id),
      phase: VALID_PHASES.has(item.phase) ? item.phase : 'before',
      task: cleanStr(item.task, 220),
      owner: cleanStr(item.owner || 'Organizer', 80),
      priority: VALID_PRIORITIES.has(item.priority) ? item.priority : 'medium',
      deadline: cleanStr(item.deadline, 20),
      dependencyIds: Array.isArray(item.dependencyIds)
        ? item.dependencyIds
            .map((d) => cleanStr(String(d), 48))
            .filter(Boolean)
            .slice(0, 6)
        : [],
      done: Boolean(item.done),
    }));

  const rawRisks = Array.isArray(raw.risks) ? raw.risks.slice(0, maxItems) : [];
  const risks = rawRisks
    .map((item, i) => {
      if (typeof item === 'string') {
        const desc = cleanStr(item, 320);
        return desc
          ? {
              id: makeId('r', i),
              severity: 'medium',
              category: 'Logistics',
              description: desc,
              mitigation: 'Confirm details with venue and suppliers prior to booking.',
              addressed: false,
            }
          : null;
      }
      if (!item || typeof item !== 'object') return null;
      const description = cleanStr(item.description || item.risk, 320);
      if (!description) return null;
      return {
        id: makeId('r', i, item.id),
        severity: VALID_PRIORITIES.has(item.severity) ? item.severity : 'medium',
        category: cleanStr(item.category || 'Operations', 60),
        description,
        mitigation: cleanStr(item.mitigation, 320) || 'Verify before final commitment.',
        addressed: Boolean(item.addressed),
      };
    })
    .filter(Boolean);

  const assumptions = Array.isArray(raw.assumptions)
    ? raw.assumptions
        .map((a) => cleanStr(String(a ?? ''), 240))
        .filter(Boolean)
        .slice(0, 20)
    : [];

  return {
    executiveSummary: cleanStr(raw.executiveSummary || raw.summary, 600),
    budget,
    schedule,
    checklist,
    risks,
    assumptions,
    contingencyRecommendation: cleanStr(raw.contingencyRecommendation, 320),
  };
}

export function validateStrictWorkhorsePlan(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Workhorse output must be a JSON object.');
  }
  if (!Array.isArray(raw.budget) || !raw.budget.length) {
    throw new Error('Workhorse output missing non-empty budget array.');
  }
  if (!Array.isArray(raw.schedule) || !raw.schedule.length) {
    throw new Error('Workhorse output missing non-empty schedule array.');
  }
  if (!Array.isArray(raw.checklist) || !raw.checklist.length) {
    throw new Error('Workhorse output missing non-empty checklist array.');
  }
  const normalized = normalizePlan(raw, { preserveRawArithmetic: true });
  // Ensure line amounts match qty * unitCost if AI omitted unitCost or keep exact values for deterministic checker
  for (const item of normalized.budget) {
    if (!item.name || !Number.isFinite(toPaise(item.amount))) {
      throw new Error('Workhorse returned an invalid budget line item.');
    }
  }
  return normalized;
}

export function normalizeDevilsAdvocateReview(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error("Devil's Advocate output must be a JSON object.");
  }
  if (!Array.isArray(raw.findings)) {
    throw new Error("Devil's Advocate output missing findings array.");
  }

  const validSections = new Set([
    'budget',
    'schedule',
    'checklist',
    'safety',
    'logistics',
    'general',
  ]);
  const findings = raw.findings
    .filter((f) => f && typeof f === 'object')
    .slice(0, 30)
    .map((f, i) => {
      const severity = VALID_SEVERITIES.has(f.severity) ? f.severity : 'warning';
      const blocksApproval =
        typeof f.blocksApproval === 'boolean' ? f.blocksApproval : severity === 'blocking';
      return {
        id: makeId('da', i, f.id),
        severity: blocksApproval ? 'blocking' : severity,
        section: validSections.has(f.section) ? f.section : 'general',
        evidence: cleanStr(f.evidence, 240),
        explanation: cleanStr(f.explanation, 320),
        recommendedCorrection: cleanStr(f.recommendedCorrection, 320),
        blocksApproval,
        source: 'ai',
      };
    })
    .filter((f) => f.explanation);

  const additionalRisks = Array.isArray(raw.additionalRisks)
    ? raw.additionalRisks
        .filter((r) => r && typeof r === 'object' && r.description)
        .slice(0, 15)
        .map((r, i) => ({
          id: makeId('dar', i, r.id),
          severity: VALID_PRIORITIES.has(r.severity) ? r.severity : 'medium',
          category: cleanStr(r.category || 'Review Risk', 60),
          description: cleanStr(r.description, 320),
          mitigation: cleanStr(r.mitigation, 320),
          addressed: false,
        }))
    : [];

  const missingAssumptions = Array.isArray(raw.missingAssumptions)
    ? raw.missingAssumptions
        .map((x) => cleanStr(String(x ?? ''), 240))
        .filter(Boolean)
        .slice(0, 12)
    : [];

  const hasBlockers = findings.some((f) => f.blocksApproval);
  const approved = Boolean(raw.approved) && !hasBlockers;

  return {
    approved,
    summary:
      cleanStr(raw.summary, 400) ||
      (hasBlockers ? 'Revisions requested before approval.' : 'Audit completed.'),
    findings,
    additionalRisks,
    missingAssumptions,
  };
}
