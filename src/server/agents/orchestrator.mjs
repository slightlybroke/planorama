import { LIMITS } from '../../../shared/constants.mjs';
import {
  buildDemoDevilsAdvocateReview,
  buildDemoMastermindBlueprint,
  buildDemoWorkhorsePlan,
  demoRefinePlan,
} from '../../../shared/demo-engine.mjs';
import {
  cleanEventBrief,
  getLocalTodayISO,
  isBriefReadyForGeneration,
  isValidCalendarDate,
} from '../../../shared/event-schema.mjs';
import { formatINR } from '../../../shared/money.mjs';
import {
  normalizeDevilsAdvocateReview,
  normalizeMastermindBlueprint,
  normalizePlan,
  validateStrictWorkhorsePlan,
} from '../../../shared/plan-schema.mjs';
import { validatePlan } from '../../../shared/validation.mjs';
import { ProviderError } from '../providers/ai-provider.mjs';
import {
  DEVILS_ADVOCATE_SCHEMA,
  DEVILS_ADVOCATE_SYSTEM_PROMPT,
  MASTERMIND_SCHEMA,
  MASTERMIND_SYSTEM_PROMPT,
  REFINEMENT_SCHEMA,
  REFINEMENT_SYSTEM_PROMPT,
  WORKHORSE_SCHEMA,
  WORKHORSE_SYSTEM_PROMPT,
  wrapUntrustedData,
} from './prompts.mjs';

function compactEventContext(event) {
  const out = {
    type: event.type,
    date: event.date,
    budgetInr: event.budget,
    guests: event.guests,
  };
  for (const k of [
    'name',
    'location',
    'durationHours',
    'venuePreference',
    'audienceType',
    'dietaryNeeds',
    'accessibilityNeeds',
    'equipmentNeeds',
    'specialInstructions',
  ]) {
    if (event[k]) out[k] = event[k];
  }
  if (event.priorities?.length) out.priorities = event.priorities;
  return out;
}

function summarizeUsage(u) {
  if (!u) return null;
  return {
    inputTokens: Number(u.inputTokens || 0),
    outputTokens: Number(u.outputTokens || 0),
    thoughtTokens: Number(u.thoughtTokens || 0),
    totalTokens: Number(u.totalTokens || 0),
  };
}

function mergeUsage(totals, u) {
  if (!u) return totals;
  return {
    inputTokens: totals.inputTokens + (u.inputTokens || 0),
    outputTokens: totals.outputTokens + (u.outputTokens || 0),
    thoughtTokens: totals.thoughtTokens + (u.thoughtTokens || 0),
    totalTokens: totals.totalTokens + (u.totalTokens || 0),
  };
}

function clampIterations(raw, defaultMax) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return defaultMax;
  return Math.max(LIMITS.MAX_ITERATIONS_MIN, Math.min(LIMITS.MAX_ITERATIONS_MAX, Math.round(n)));
}

/**
 * Genuine multi-agent orchestrator:
 * Intake -> Mastermind -> (Workhorse -> Deterministic Validation -> Devil's Advocate) x N -> Final Result
 */
export async function orchestratePlanning({
  mode = 'demo',
  apiKey = '',
  model,
  provider,
  rawEvent,
  today,
  maxIterations = LIMITS.DEFAULT_MAX_ITERATIONS,
  signal,
  onEvent = () => {},
}) {
  const todayISO = isValidCalendarDate(today) ? today : getLocalTodayISO();
  const event = cleanEventBrief(rawEvent, { today: todayISO });

  if (!isBriefReadyForGeneration(event, { today: todayISO })) {
    const err = new Error(
      'Cannot generate plan: all four required fields (type, future date, budget, guests) must be valid and confirmed in the event brief.'
    );
    err.statusCode = 400;
    throw err;
  }

  const isGemini = mode === 'gemini';
  if (isGemini && !apiKey) {
    throw new ProviderError(
      'Gemini mode requires an API key or server-configured GEMINI_API_KEY.',
      {
        code: 'INVALID_KEY',
        status: 401,
      }
    );
  }

  const boundedIterations = clampIterations(maxIterations, LIMITS.DEFAULT_MAX_ITERATIONS);
  const executionTrace = [];
  let totalUsage = { inputTokens: 0, outputTokens: 0, thoughtTokens: 0, totalTokens: 0 };
  const pipelineStart = Date.now();

  function emitStep(entry) {
    const record = {
      timestamp: new Date().toISOString(),
      executionMode: isGemini ? 'gemini' : 'demo',
      ...entry,
    };
    executionTrace.push(record);
    onEvent({ type: 'trace', entry: record });
    return record;
  }

  const checkAbort = () => {
    if (signal?.aborted) {
      throw new ProviderError('Planning run cancelled by user.', {
        code: 'CANCELLED',
        status: 499,
      });
    }
  };

  // --- Stage 1: Mastermind ---
  checkAbort();
  emitStep({
    agent: 'Mastermind',
    stage: 'decompose',
    iteration: 0,
    status: 'started',
    taskSummary: `Decomposing ${event.type} (${event.guests} guests, ${formatINR(event.budget)}) into blueprint & acceptance criteria.`,
    findings: [],
    revisionRequests: [],
    resolutionStatus: 'in_progress',
    durationMs: 0,
    usage: null,
  });

  let blueprint;
  let mastermindDuration = 0;
  let mastermindUsage = null;
  const compactBrief = compactEventContext(event);

  if (isGemini) {
    const res = await provider.generateStructured({
      apiKey,
      model,
      systemInstruction: MASTERMIND_SYSTEM_PROMPT,
      schema: MASTERMIND_SCHEMA,
      maxOutputTokens: 2048,
      signal,
      input: wrapUntrustedData({ event: compactBrief }),
    });
    blueprint = normalizeMastermindBlueprint(res.data);
    mastermindDuration = res.durationMs;
    mastermindUsage = summarizeUsage(res.usage);
    totalUsage = mergeUsage(totalUsage, mastermindUsage);
  } else {
    const t0 = Date.now();
    blueprint = normalizeMastermindBlueprint(buildDemoMastermindBlueprint(event));
    mastermindDuration = Date.now() - t0;
  }

  emitStep({
    agent: 'Mastermind',
    stage: 'decompose',
    iteration: 0,
    status: 'completed',
    taskSummary: `${blueprint.summary} (${blueprint.planningSteps.length} steps, ${blueprint.acceptanceCriteria.length} criteria)`,
    findings: [],
    revisionRequests: [],
    resolutionStatus: 'completed',
    durationMs: mastermindDuration,
    usage: mastermindUsage,
  });

  // --- Stage 2..N: Workhorse -> Deterministic Validation -> Devil's Advocate ---
  let bestCandidate = null;
  let previousPlan = null;
  let revisionFeedback = [];
  let finalReview = null;
  let approved = false;
  let iterationsExecuted = 0;

  for (let iteration = 1; iteration <= boundedIterations; iteration++) {
    iterationsExecuted = iteration;
    checkAbort();

    // 2A. Workhorse
    emitStep({
      agent: 'Workhorse',
      stage: iteration === 1 ? 'draft' : 'revise',
      iteration,
      status: 'started',
      taskSummary:
        iteration === 1
          ? 'Generating tailored budget, chronological schedule, phased checklist, and assumptions.'
          : `Revising plan to resolve ${revisionFeedback.length} blocking finding(s) from Round ${iteration - 1}.`,
      findings: [],
      revisionRequests: [],
      resolutionStatus: 'in_progress',
      durationMs: 0,
      usage: null,
    });

    let candidatePlan;
    let workhorseDuration = 0;
    let workhorseUsage = null;

    if (isGemini) {
      const workhorseInput =
        iteration === 1
          ? { event: compactBrief, blueprint }
          : {
              event: compactBrief,
              blueprint: {
                budgetStrategy: blueprint.budgetStrategy,
                scheduleWindow: blueprint.scheduleWindow,
                acceptanceCriteria: blueprint.acceptanceCriteria,
              },
              previousPlan,
              revisionFeedback,
            };

      const res = await provider.generateStructured({
        apiKey,
        model,
        systemInstruction: WORKHORSE_SYSTEM_PROMPT,
        schema: WORKHORSE_SCHEMA,
        maxOutputTokens: 6144,
        signal,
        input: wrapUntrustedData(workhorseInput),
      });
      candidatePlan = validateStrictWorkhorsePlan(res.data);
      workhorseDuration = res.durationMs;
      workhorseUsage = summarizeUsage(res.usage);
      totalUsage = mergeUsage(totalUsage, workhorseUsage);
    } else {
      const t0 = Date.now();
      candidatePlan = buildDemoWorkhorsePlan(event, { introduceDefect: iteration === 1 });
      workhorseDuration = Date.now() - t0;
    }

    emitStep({
      agent: 'Workhorse',
      stage: iteration === 1 ? 'draft' : 'revise',
      iteration,
      status: 'completed',
      taskSummary: `Drafted ${candidatePlan.budget.length} budget lines, ${candidatePlan.schedule.length} schedule blocks, and ${candidatePlan.checklist.length} tasks.`,
      findings: [],
      revisionRequests: [],
      resolutionStatus: 'completed',
      durationMs: workhorseDuration,
      usage: workhorseUsage,
    });

    // 2B. Deterministic Validation
    checkAbort();
    const detStart = Date.now();
    const deterministicResult = validatePlan(candidatePlan, event, { today: todayISO });
    const detDuration = Date.now() - detStart;
    const detBlockers = deterministicResult.findings.filter((f) => f.blocksApproval);

    emitStep({
      agent: 'Deterministic Validator',
      stage: 'validate',
      iteration,
      status: 'completed',
      taskSummary: detBlockers.length
        ? `Detected ${detBlockers.length} blocking error(s) and ${deterministicResult.warningCount} warning(s).`
        : `All deterministic arithmetic, schedule, and dependency checks passed (${deterministicResult.warningCount} warning(s)).`,
      findings: deterministicResult.findings.map(
        (f) => `${f.severity.toUpperCase()}: ${f.message}`
      ),
      revisionRequests: detBlockers.map((f) => f.recommendation).filter(Boolean),
      resolutionStatus: detBlockers.length ? 'failed' : 'passed',
      durationMs: detDuration,
      usage: null,
    });

    // 2C. Devil's Advocate
    checkAbort();
    emitStep({
      agent: "Devil's Advocate",
      stage: 'audit',
      iteration,
      status: 'started',
      taskSummary:
        'Auditing cost realism, overlaps, safety, accessibility, capacity, and missing logistics.',
      findings: [],
      revisionRequests: [],
      resolutionStatus: 'in_progress',
      durationMs: 0,
      usage: null,
    });

    let daReview;
    let daDuration = 0;
    let daUsage = null;

    if (isGemini) {
      const res = await provider.generateStructured({
        apiKey,
        model,
        systemInstruction: DEVILS_ADVOCATE_SYSTEM_PROMPT,
        schema: DEVILS_ADVOCATE_SCHEMA,
        maxOutputTokens: 2048,
        signal,
        input: wrapUntrustedData({
          event: compactBrief,
          acceptanceCriteria: blueprint.acceptanceCriteria,
          plan: candidatePlan,
          deterministicFindings: deterministicResult.findings,
        }),
      });
      daReview = normalizeDevilsAdvocateReview(res.data);
      daDuration = res.durationMs;
      daUsage = summarizeUsage(res.usage);
      totalUsage = mergeUsage(totalUsage, daUsage);
    } else {
      const t0 = Date.now();
      daReview = normalizeDevilsAdvocateReview(
        buildDemoDevilsAdvocateReview(candidatePlan, event, iteration)
      );
      daDuration = Date.now() - t0;
    }

    // Merge Devil's Advocate additional risks & missing assumptions
    const mergedPlan = normalizePlan(
      {
        ...candidatePlan,
        risks: [...candidatePlan.risks, ...(daReview.additionalRisks || [])],
        assumptions: [
          ...new Set([
            ...(candidatePlan.assumptions || []),
            ...(daReview.missingAssumptions || []),
          ]),
        ],
      },
      { preserveRawArithmetic: true }
    );

    const aiBlockers = daReview.findings.filter((f) => f.blocksApproval);
    const totalBlockerCount = detBlockers.length + aiBlockers.length;
    const roundApproved = totalBlockerCount === 0 && daReview.approved;

    const combinedRevisionRequests = [
      ...detBlockers.map((f) => `[${f.section}] ${f.message} Fix: ${f.recommendation}`),
      ...aiBlockers.map((f) => `[${f.section}] ${f.explanation} Fix: ${f.recommendedCorrection}`),
    ];

    emitStep({
      agent: "Devil's Advocate",
      stage: 'audit',
      iteration,
      status: 'completed',
      taskSummary: roundApproved
        ? `Approved Round ${iteration} plan.`
        : `Rejected Round ${iteration}: ${totalBlockerCount} blocking issue(s) require revision.`,
      findings: daReview.findings.map(
        (f) => `${f.severity.toUpperCase()} [${f.section}]: ${f.explanation}`
      ),
      revisionRequests: combinedRevisionRequests,
      resolutionStatus: roundApproved ? 'approved' : 'revision_requested',
      durationMs: daDuration,
      usage: daUsage,
    });

    const candidateSnapshot = {
      plan: mergedPlan,
      validation: deterministicResult,
      daReview,
      aiIssues: daReview.findings,
      totalBlockerCount,
      iteration,
    };

    if (!bestCandidate || totalBlockerCount <= bestCandidate.totalBlockerCount) {
      bestCandidate = candidateSnapshot;
    }

    if (roundApproved) {
      approved = true;
      finalReview = candidateSnapshot;
      break;
    }

    previousPlan = mergedPlan;
    revisionFeedback = combinedRevisionRequests;
  }

  const chosen = finalReview || bestCandidate;
  const finalValidation = validatePlan(chosen.plan, event, {
    today: todayISO,
    edited: false,
    aiIssues: chosen.aiIssues,
  });

  const payload = {
    mode: isGemini ? 'gemini' : 'demo',
    model: isGemini ? model : 'deterministic-demo-v3',
    approved,
    iterationsUsed: iterationsExecuted,
    selectedRound: chosen.iteration,
    maxIterations: boundedIterations,
    blueprint,
    plan: chosen.plan,
    validation: finalValidation,
    aiFindings: chosen.aiIssues,
    reviewSummary: chosen.daReview.summary,
    trace: executionTrace,
    usage: isGemini ? totalUsage : null,
    durationMs: Date.now() - pipelineStart,
  };

  onEvent({ type: 'result', payload });
  return payload;
}

/**
 * Targeted plan refinement that preserves the existing plan unless the revision succeeds.
 */
export async function refineExistingPlan({
  mode = 'demo',
  apiKey = '',
  model,
  provider,
  rawEvent,
  rawPlan,
  instruction,
  today,
  signal,
}) {
  if (typeof instruction !== 'string' || !instruction.trim()) {
    const err = new Error('Enter a refinement instruction first.');
    err.statusCode = 400;
    throw err;
  }
  if (instruction.length > LIMITS.MAX_REFINEMENT_LENGTH) {
    const err = new Error(
      `Refinement instruction cannot exceed ${LIMITS.MAX_REFINEMENT_LENGTH} characters.`
    );
    err.statusCode = 400;
    throw err;
  }

  const todayISO = isValidCalendarDate(today) ? today : getLocalTodayISO();
  const event = cleanEventBrief(rawEvent, { today: todayISO });
  const existingPlan = normalizePlan(rawPlan);

  if (mode !== 'gemini') {
    const t0 = Date.now();
    const res = demoRefinePlan(existingPlan, event, instruction.trim());
    const refinedPlan = normalizePlan(res.plan, { preserveRawArithmetic: true });
    const validation = validatePlan(refinedPlan, res.event, { today: todayISO, edited: false });
    return {
      mode: 'demo',
      model: 'deterministic-demo-v3',
      event: res.event,
      plan: refinedPlan,
      validation,
      changeSummary: res.summary,
      usage: null,
      durationMs: Date.now() - t0,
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

  const res = await provider.generateStructured({
    apiKey,
    model,
    systemInstruction: REFINEMENT_SYSTEM_PROMPT,
    schema: REFINEMENT_SCHEMA,
    maxOutputTokens: 6144,
    signal,
    input: wrapUntrustedData({
      event: compactEventContext(event),
      currentPlan: existingPlan,
      instruction: instruction.trim(),
    }),
  });

  const data = res.data || {};
  const nextEvent = cleanEventBrief(
    {
      ...event,
      ...(Number.isInteger(data.updatedBudgetCeilingInr) &&
      data.updatedBudgetCeilingInr >= LIMITS.MIN_BUDGET_INR
        ? { budget: data.updatedBudgetCeilingInr }
        : {}),
      ...(Number.isInteger(data.updatedGuests) && data.updatedGuests >= LIMITS.MIN_GUESTS
        ? { guests: data.updatedGuests }
        : {}),
      ...(typeof data.updatedAccessibilityNeeds === 'string' &&
      data.updatedAccessibilityNeeds.trim()
        ? { accessibilityNeeds: data.updatedAccessibilityNeeds.trim() }
        : {}),
      briefConfirmed: true,
    },
    { today: todayISO }
  );

  const refinedPlan = validateStrictWorkhorsePlan(data.plan);
  const validation = validatePlan(refinedPlan, nextEvent, { today: todayISO, edited: true });

  return {
    mode: 'gemini',
    model: res.model,
    event: nextEvent,
    plan: refinedPlan,
    validation,
    changeSummary: String(data.changeSummary || 'Applied requested refinement.').slice(0, 320),
    usage: summarizeUsage(res.usage),
    durationMs: res.durationMs,
  };
}
