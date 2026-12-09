import { CHECKLIST_PHASES, FIELD_STATES, LIMITS, SEVERITIES } from './constants.mjs';
import {
  cleanEventBrief,
  getLocalTodayISO,
  isPastDate,
  isValidCalendarDate,
} from './event-schema.mjs';
import {
  computeLineTotalPaise,
  formatINRFromPaise,
  fromPaise,
  sumBudgetPaise,
  toPaise,
} from './money.mjs';

export function parseTimeMinutes(hhmm) {
  if (typeof hhmm !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) {
    return NaN;
  }
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function finding(id, severity, section, message, evidence, recommendation, field = '') {
  return {
    id,
    severity,
    section,
    message,
    evidence: evidence || '',
    recommendation: recommendation || '',
    blocksApproval: severity === SEVERITIES.BLOCKING,
    field,
    source: 'deterministic',
  };
}

function detectCycleInDependencies(items) {
  const idMap = new Map(items.map((item) => [item.id, item]));
  const state = new Map(); // 0 = visiting, 1 = visited

  function dfs(id) {
    const s = state.get(id);
    if (s === 0) return true;
    if (s === 1) return false;
    state.set(id, 0);
    const node = idMap.get(id);
    if (node && Array.isArray(node.dependencyIds)) {
      for (const dep of node.dependencyIds) {
        if (idMap.has(dep) && dfs(dep)) return true;
      }
    }
    state.set(id, 1);
    return false;
  }

  for (const item of items) {
    if (dfs(item.id)) return true;
  }
  return false;
}

/**
 * Deterministic, Gemini-independent validation engine.
 * Authoritative for all arithmetic, bounds, time-range, overlap, dependency, and readiness checks.
 */
export function validatePlan(plan, rawEvent = {}, options = {}) {
  const todayISO = isValidCalendarDate(options.today) ? options.today : getLocalTodayISO();
  const event = cleanEventBrief(rawEvent, { today: todayISO });
  const findings = [];

  if (!event.type) {
    findings.push(
      finding(
        'DET-EVENT-TYPE',
        SEVERITIES.BLOCKING,
        'general',
        'Missing event type.',
        'Event type is empty.',
        'Specify the type of event in the brief.',
        'type'
      )
    );
  }
  if (!event.date || !isValidCalendarDate(event.date) || isPastDate(event.date, todayISO)) {
    findings.push(
      finding(
        'DET-EVENT-DATE',
        SEVERITIES.BLOCKING,
        'general',
        'Invalid or missing event date.',
        event.fieldStates.date?.reason || 'No valid future YYYY-MM-DD date.',
        'Provide a valid today-or-future YYYY-MM-DD event date.',
        'date'
      )
    );
  }
  if (
    event.budget === '' ||
    !Number.isFinite(Number(event.budget)) ||
    Number(event.budget) < LIMITS.MIN_BUDGET_INR
  ) {
    findings.push(
      finding(
        'DET-EVENT-BUDGET',
        SEVERITIES.BLOCKING,
        'budget',
        'Invalid or missing total budget.',
        event.fieldStates.budget?.reason || 'Total budget must be at least ₹100.',
        'Enter a valid total budget in INR.',
        'budget'
      )
    );
  }
  if (
    event.guests === '' ||
    !Number.isFinite(Number(event.guests)) ||
    Number(event.guests) < LIMITS.MIN_GUESTS
  ) {
    findings.push(
      finding(
        'DET-EVENT-GUESTS',
        SEVERITIES.BLOCKING,
        'general',
        'Invalid or missing guest count.',
        event.fieldStates.guests?.reason || 'Guest count must be at least 1.',
        'Enter an integer guest count of at least 1.',
        'guests'
      )
    );
  }

  if (!plan || typeof plan !== 'object') {
    findings.push(
      finding(
        'DET-PLAN-MISSING',
        SEVERITIES.BLOCKING,
        'general',
        'Plan object is missing or malformed.',
        'No structured plan object provided.',
        'Regenerate the plan.'
      )
    );
    return finalizeValidation(findings, event, null, options);
  }

  // Duplicate ID checks across all sections
  const seenIds = new Set();
  for (const [secName, list] of [
    ['budget', plan.budget],
    ['schedule', plan.schedule],
    ['checklist', plan.checklist],
    ['risks', plan.risks],
  ]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      if (!item.id || typeof item.id !== 'string') {
        findings.push(
          finding(
            `DET-ID-MISSING-${secName.toUpperCase()}`,
            SEVERITIES.BLOCKING,
            secName === 'risks' ? 'general' : secName,
            `Missing item identifier in ${secName}.`,
            JSON.stringify(item).slice(0, 80),
            'Assign unique identifiers to every plan item.'
          )
        );
      } else if (seenIds.has(item.id)) {
        findings.push(
          finding(
            `DET-ID-DUP-${item.id}`,
            SEVERITIES.BLOCKING,
            secName === 'risks' ? 'general' : secName,
            `Duplicate identifier "${item.id}" detected in ${secName}.`,
            `ID "${item.id}" appears more than once.`,
            'Ensure every budget, schedule, checklist, and risk item has a unique ID.'
          )
        );
      } else {
        seenIds.add(item.id);
      }
    }
  }

  // 1. Budget validation (minor units)
  const availablePaise = event.budget !== '' ? toPaise(event.budget) : 0;
  let allocatedPaise = 0;
  let contingencyPaise = 0;
  let foodPaise = 0;
  const byCategory = {};

  if (!Array.isArray(plan.budget) || !plan.budget.length) {
    findings.push(
      finding(
        'DET-BUDGET-EMPTY',
        SEVERITIES.BLOCKING,
        'budget',
        'Budget breakdown is empty.',
        '0 line items found.',
        'Add itemized expense entries covering the event.'
      )
    );
  } else {
    for (let idx = 0; idx < plan.budget.length; idx++) {
      const item = plan.budget[idx];
      if (!item || typeof item.name !== 'string' || !item.name.trim()) {
        findings.push(
          finding(
            `DET-BUDGET-NAME-${idx}`,
            SEVERITIES.BLOCKING,
            'budget',
            `Budget row #${idx + 1} is missing an item name.`,
            `Row ${idx + 1}`,
            'Provide a descriptive name for every budget line.'
          )
        );
      }
      const qty = Number(item?.quantity ?? 1);
      const unitPaise = toPaise(item?.unitCost ?? item?.amount);
      const amountPaise = toPaise(item?.amount);

      if (!Number.isFinite(qty) || qty <= 0) {
        findings.push(
          finding(
            `DET-BUDGET-QTY-${item?.id || idx}`,
            SEVERITIES.BLOCKING,
            'budget',
            `Invalid quantity for "${item?.name || 'item'}".`,
            `Quantity: ${item?.quantity}`,
            'Set quantity to a positive number.'
          )
        );
      }
      if (
        !Number.isFinite(unitPaise) ||
        unitPaise < 0 ||
        !Number.isFinite(amountPaise) ||
        amountPaise < 0
      ) {
        findings.push(
          finding(
            `DET-BUDGET-NEG-${item?.id || idx}`,
            SEVERITIES.BLOCKING,
            'budget',
            `Negative or non-finite cost for "${item?.name || 'item'}".`,
            `unitCost=${item?.unitCost}, amount=${item?.amount}`,
            'Use nonnegative finite INR amounts.'
          )
        );
      } else {
        const expectedLinePaise = computeLineTotalPaise(qty, item?.unitCost ?? item?.amount);
        if (
          item?.unitCost !== undefined &&
          item?.unitCost !== '' &&
          Number.isFinite(expectedLinePaise) &&
          Math.abs(amountPaise - expectedLinePaise) > 1
        ) {
          findings.push(
            finding(
              `DET-BUDGET-ARITH-${item?.id || idx}`,
              SEVERITIES.BLOCKING,
              'budget',
              `Line arithmetic mismatch on "${item?.name || 'item'}".`,
              `${qty} × ${formatINRFromPaise(unitPaise)} = ${formatINRFromPaise(expectedLinePaise)}, but row total is ${formatINRFromPaise(amountPaise)}.`,
              `Update total to ${formatINRFromPaise(expectedLinePaise)}.`
            )
          );
        }

        const cat = item?.category || 'Other';
        byCategory[cat] = (byCategory[cat] || 0) + amountPaise;
        if (/contingenc|reserve|buffer/i.test(`${cat} ${item?.name || ''}`)) {
          contingencyPaise += amountPaise;
        }
        if (/food|catering|refreshment|beverage|meal|snack/i.test(`${cat} ${item?.name || ''}`)) {
          foodPaise += amountPaise;
        }
      }
    }

    allocatedPaise = sumBudgetPaise(plan.budget);

    if (availablePaise > 0 && allocatedPaise > availablePaise) {
      const overagePaise = allocatedPaise - availablePaise;
      findings.push(
        finding(
          'DET-BUDGET-OVERRUN',
          SEVERITIES.BLOCKING,
          'budget',
          'Allocated budget exceeds total budget ceiling.',
          `Allocated ${formatINRFromPaise(allocatedPaise)} vs ceiling ${formatINRFromPaise(availablePaise)} (over by ${formatINRFromPaise(overagePaise)}).`,
          `Reduce line items by at least ${formatINRFromPaise(overagePaise)} so total stays within budget.`
        )
      );
    }

    if (contingencyPaise <= 0) {
      findings.push(
        finding(
          'DET-BUDGET-CONTINGENCY-MISSING',
          SEVERITIES.BLOCKING,
          'budget',
          'Missing contingency reserve.',
          'Contingency line allocation is ₹0.',
          'Allocate at least 5%–10% of the budget to a dedicated Contingency reserve.'
        )
      );
    } else if (availablePaise > 0 && contingencyPaise / availablePaise < 0.05) {
      findings.push(
        finding(
          'DET-BUDGET-CONTINGENCY-LOW',
          SEVERITIES.WARNING,
          'budget',
          'Contingency reserve is below 5% of total budget.',
          `Contingency is ${formatINRFromPaise(contingencyPaise)} (${((contingencyPaise / availablePaise) * 100).toFixed(1)}%).`,
          'Consider increasing contingency to 8%–10% to absorb unexpected vendor or logistics costs.'
        )
      );
    }

    if (availablePaise > 0 && allocatedPaise < availablePaise * 0.75) {
      findings.push(
        finding(
          'DET-BUDGET-UNDERALLOCATED',
          SEVERITIES.INFO,
          'budget',
          'More than 25% of the budget remains unallocated.',
          `Remaining unallocated buffer: ${formatINRFromPaise(availablePaise - allocatedPaise)}.`,
          'Confirm whether remaining funds are intentionally held back or can improve priority areas.'
        )
      );
    }

    if (event.guests && availablePaise > 0) {
      const perGuestPaise = Math.round(availablePaise / Number(event.guests));
      if (perGuestPaise < 15000) {
        findings.push(
          finding(
            'DET-BUDGET-TIGHT-PER-GUEST',
            SEVERITIES.WARNING,
            'budget',
            'Very tight budget per guest.',
            `Total budget works out to ${formatINRFromPaise(perGuestPaise)} per guest for ${event.guests} guests.`,
            'Verify whether food, venue, or sponsor support can offset per-guest costs.'
          )
        );
      } else if (
        Number(event.guests) >= 10 &&
        foodPaise > 0 &&
        foodPaise / Number(event.guests) < 8000
      ) {
        findings.push(
          finding(
            'DET-BUDGET-LOW-FOOD',
            SEVERITIES.WARNING,
            'budget',
            'Food & beverage allowance per guest appears low.',
            `Food allocation is ${formatINRFromPaise(Math.round(foodPaise / Number(event.guests)))} per guest.`,
            'Confirm catering quotes or adjust meal scope (e.g., light snacks vs full meal).'
          )
        );
      }
    }
  }

  // 2. Schedule validation
  let conflictCount = 0;
  let totalScheduleMinutes = 0;
  let scheduleStart = '';
  let scheduleEnd = '';

  if (!Array.isArray(plan.schedule) || !plan.schedule.length) {
    findings.push(
      finding(
        'DET-SCHEDULE-EMPTY',
        SEVERITIES.BLOCKING,
        'schedule',
        'Event schedule is empty.',
        '0 schedule blocks found.',
        'Add chronological schedule blocks including setup, main activities, and cleanup.'
      )
    );
  } else {
    let prevEnd = -1;
    let prevTitle = '';
    let hasSetup = false;
    let hasCleanup = false;
    let minStart = Infinity;
    let maxEnd = -1;

    for (let idx = 0; idx < plan.schedule.length; idx++) {
      const slot = plan.schedule[idx];
      const title = slot?.title?.trim() || `Slot #${idx + 1}`;
      if (!slot?.title?.trim()) {
        findings.push(
          finding(
            `DET-SCHED-TITLE-${slot?.id || idx}`,
            SEVERITIES.BLOCKING,
            'schedule',
            `Schedule block #${idx + 1} is missing an activity title.`,
            `Time ${slot?.start || '?'}–${slot?.end || '?'}`,
            'Add a clear title for this schedule entry.'
          )
        );
      }

      const startMin = parseTimeMinutes(slot?.start);
      const endMin = parseTimeMinutes(slot?.end);
      if (!Number.isFinite(startMin) || !Number.isFinite(endMin)) {
        findings.push(
          finding(
            `DET-SCHED-TIME-FMT-${slot?.id || idx}`,
            SEVERITIES.BLOCKING,
            'schedule',
            `Invalid time format on "${title}".`,
            `start="${slot?.start}", end="${slot?.end}"`,
            'Use 24-hour HH:MM format (00:00–23:59).'
          )
        );
        conflictCount++;
        continue;
      }

      if (endMin <= startMin) {
        findings.push(
          finding(
            `DET-SCHED-RANGE-${slot?.id || idx}`,
            SEVERITIES.BLOCKING,
            'schedule',
            `End time must be after start time for "${title}".`,
            `${slot.start} – ${slot.end}`,
            'Adjust start or end time so duration is positive on the same event day.'
          )
        );
        conflictCount++;
      } else {
        const dur = endMin - startMin;
        totalScheduleMinutes += dur;
        minStart = Math.min(minStart, startMin);
        maxEnd = Math.max(maxEnd, endMin);
        if (dur < 10) {
          findings.push(
            finding(
              `DET-SCHED-SHORT-${slot?.id || idx}`,
              SEVERITIES.INFO,
              'schedule',
              `Very short schedule slot (${dur} min) for "${title}".`,
              `${slot.start}–${slot.end}`,
              'Confirm whether 10+ minutes is needed for transitions.'
            )
          );
        }
      }

      if (prevEnd >= 0 && startMin < prevEnd) {
        findings.push(
          finding(
            `DET-SCHED-OVERLAP-${slot?.id || idx}`,
            SEVERITIES.BLOCKING,
            'schedule',
            `Schedule conflict between "${prevTitle}" and "${title}".`,
            `"${title}" starts at ${slot.start} before "${prevTitle}" ends (previous end: ${String(Math.floor(prevEnd / 60)).padStart(2, '0')}:${String(prevEnd % 60).padStart(2, '0')}).`,
            'Shift start/end times so activities are chronological and non-overlapping.'
          )
        );
        conflictCount++;
      }

      if (slot?.kind === 'setup' || /setup|safety check|load-?in|prep/i.test(title)) {
        hasSetup = true;
      }
      if (slot?.kind === 'cleanup' || /clean|teardown|strike|wrap-?up|close/i.test(title)) {
        hasCleanup = true;
      }

      if (Number.isFinite(endMin)) {
        if (endMin > prevEnd) {
          prevEnd = endMin;
          prevTitle = title;
        }
      }
    }

    if (Number.isFinite(minStart) && minStart < maxEnd) {
      scheduleStart = `${String(Math.floor(minStart / 60)).padStart(2, '0')}:${String(minStart % 60).padStart(2, '0')}`;
      scheduleEnd = `${String(Math.floor(maxEnd / 60)).padStart(2, '0')}:${String(maxEnd % 60).padStart(2, '0')}`;
    }

    if (!hasSetup) {
      findings.push(
        finding(
          'DET-SCHED-NO-SETUP',
          SEVERITIES.WARNING,
          'schedule',
          'Schedule has no dedicated setup & safety check block.',
          'No setup/load-in activity found.',
          'Add 30–60 minutes before guest arrival for setup, AV checks, and safety inspection.'
        )
      );
    }
    if (!hasCleanup) {
      findings.push(
        finding(
          'DET-SCHED-NO-CLEANUP',
          SEVERITIES.WARNING,
          'schedule',
          'Schedule has no cleanup / teardown block.',
          'No cleanup or wrap-up block found.',
          'Add post-event teardown, waste clearance, and venue handover time.'
        )
      );
    }
    if (event.durationHours && totalScheduleMinutes > 0) {
      const expectedMin = Number(event.durationHours) * 60;
      if (Math.abs(totalScheduleMinutes - expectedMin) > 180) {
        findings.push(
          finding(
            'DET-SCHED-DURATION-DIFF',
            SEVERITIES.INFO,
            'schedule',
            `Scheduled duration (${(totalScheduleMinutes / 60).toFixed(1)}h) differs from brief duration (${event.durationHours}h).`,
            `Run-of-show spans ${scheduleStart}–${scheduleEnd}.`,
            'Adjust schedule blocks or update event duration if intentional (e.g., multi-day hackathon).'
          )
        );
      }
    }
  }

  // 3. Checklist validation
  if (!Array.isArray(plan.checklist) || !plan.checklist.length) {
    findings.push(
      finding(
        'DET-CHECKLIST-EMPTY',
        SEVERITIES.BLOCKING,
        'checklist',
        'Action checklist is empty.',
        '0 tasks found.',
        'Add phased tasks with owners and deadlines.'
      )
    );
  } else {
    const taskIds = new Set(plan.checklist.map((t) => t?.id).filter(Boolean));
    const phaseCounts = Object.fromEntries(CHECKLIST_PHASES.map((p) => [p.id, 0]));
    let hasSafetyOrAccess = false;

    for (let idx = 0; idx < plan.checklist.length; idx++) {
      const task = plan.checklist[idx];
      if (!task?.task?.trim() || !task?.owner?.trim()) {
        findings.push(
          finding(
            `DET-TASK-FIELDS-${task?.id || idx}`,
            SEVERITIES.BLOCKING,
            'checklist',
            `Checklist item #${idx + 1} is missing a task description or owner.`,
            `task="${task?.task || ''}", owner="${task?.owner || ''}"`,
            'Assign both a clear action and an owner.'
          )
        );
      }
      if (task?.phase && task.phase in phaseCounts) {
        phaseCounts[task.phase]++;
      }
      if (
        /safety|first aid|emergency|exit|access|wheelchair|ramp|dietary/i.test(task?.task || '')
      ) {
        hasSafetyOrAccess = true;
      }

      if (task?.deadline) {
        if (!isValidCalendarDate(task.deadline)) {
          findings.push(
            finding(
              `DET-TASK-DEADLINE-FMT-${task?.id || idx}`,
              SEVERITIES.WARNING,
              'checklist',
              `Invalid deadline format on task "${task.task.slice(0, 40)}".`,
              `deadline="${task.deadline}"`,
              'Use YYYY-MM-DD format for task deadlines.'
            )
          );
        } else if (event.date && isValidCalendarDate(event.date)) {
          if (task.phase === 'before' && task.deadline > event.date) {
            findings.push(
              finding(
                `DET-TASK-DEADLINE-LATE-${task?.id || idx}`,
                SEVERITIES.BLOCKING,
                'checklist',
                `Pre-event task "${task.task.slice(0, 40)}" deadline (${task.deadline}) is after the event date (${event.date}).`,
                `Phase: before; deadline: ${task.deadline}`,
                `Move the deadline on or before ${event.date}.`
              )
            );
          } else if (task.phase === 'after' && task.deadline < event.date) {
            findings.push(
              finding(
                `DET-TASK-DEADLINE-EARLY-${task?.id || idx}`,
                SEVERITIES.WARNING,
                'checklist',
                `Post-event task "${task.task.slice(0, 40)}" deadline (${task.deadline}) is before the event date (${event.date}).`,
                `Phase: after; deadline: ${task.deadline}`,
                `Set post-event follow-up deadlines on or after ${event.date}.`
              )
            );
          }
        }
      }

      if (Array.isArray(task?.dependencyIds)) {
        for (const depId of task.dependencyIds) {
          if (depId === task.id) {
            findings.push(
              finding(
                `DET-TASK-SELF-DEP-${task.id}`,
                SEVERITIES.BLOCKING,
                'checklist',
                `Task "${task.task.slice(0, 40)}" cannot depend on itself.`,
                `dependencyIds contains "${depId}"`,
                'Remove self-referencing task dependency.'
              )
            );
          } else if (!taskIds.has(depId)) {
            findings.push(
              finding(
                `DET-TASK-MISSING-DEP-${task.id}-${depId}`,
                SEVERITIES.WARNING,
                'checklist',
                `Task "${task.task.slice(0, 40)}" references missing dependency "${depId}".`,
                `Missing task ID: ${depId}`,
                'Link to an existing task ID or remove the broken dependency.'
              )
            );
          }
        }
      }
    }

    if (detectCycleInDependencies(plan.checklist)) {
      findings.push(
        finding(
          'DET-TASK-DEP-CYCLE',
          SEVERITIES.BLOCKING,
          'checklist',
          'Circular task dependency detected in checklist.',
          'One or more tasks depend on each other in a cycle.',
          'Break the circular dependency so tasks follow a valid execution order.'
        )
      );
    }

    for (const phase of CHECKLIST_PHASES) {
      if (phaseCounts[phase.id] === 0) {
        findings.push(
          finding(
            `DET-TASK-PHASE-EMPTY-${phase.id}`,
            SEVERITIES.WARNING,
            'checklist',
            `No checklist tasks assigned to "${phase.label}".`,
            `Phase "${phase.id}" count: 0`,
            `Add at least one action item under "${phase.label}".`
          )
        );
      }
    }

    if (!hasSafetyOrAccess) {
      findings.push(
        finding(
          'DET-TASK-NO-SAFETY-ACCESS',
          SEVERITIES.WARNING,
          'safety',
          'Checklist lacks an explicit safety, emergency, or accessibility task.',
          'No checklist item mentions safety, first aid, exits, dietary, or accessibility.',
          'Add concrete safety and accessibility verification tasks.'
        )
      );
    }
  }

  // 4. Risk & assumption completeness
  if (!Array.isArray(plan.risks) || !plan.risks.length) {
    findings.push(
      finding(
        'DET-RISKS-EMPTY',
        SEVERITIES.WARNING,
        'logistics',
        'No risks or mitigations recorded.',
        '0 risk items found.',
        'Document key vendor, capacity, safety, and contingency risks.'
      )
    );
  }
  if (!Array.isArray(plan.assumptions) || !plan.assumptions.length) {
    findings.push(
      finding(
        'DET-ASSUMPTIONS-EMPTY',
        SEVERITIES.INFO,
        'general',
        'No unverified assumptions listed.',
        '0 assumptions recorded.',
        'List supplier quotes, venue capacity, and permit assumptions that require confirmation.'
      )
    );
  }

  return finalizeValidation(findings, event, plan, {
    availablePaise,
    allocatedPaise,
    contingencyPaise,
    byCategory,
    conflictCount,
    scheduleStart,
    scheduleEnd,
    totalScheduleMinutes,
    edited: Boolean(options.edited),
    aiIssues: Array.isArray(options.aiIssues) ? options.aiIssues : [],
  });
}

function finalizeValidation(findings, event, plan, metrics) {
  const blockingCount = findings.filter((f) => f.severity === SEVERITIES.BLOCKING).length;
  const warningCount = findings.filter((f) => f.severity === SEVERITIES.WARNING).length;
  const infoCount = findings.filter((f) => f.severity === SEVERITIES.INFO).length;

  const availablePaise =
    metrics?.availablePaise ?? (event.budget !== '' ? toPaise(event.budget) : 0);
  const allocatedPaise = metrics?.allocatedPaise ?? 0;
  const remainingPaise = availablePaise - allocatedPaise;
  const contingencyPaise = metrics?.contingencyPaise ?? 0;
  const perGuestPaise =
    event.guests && Number(event.guests) > 0 && allocatedPaise > 0
      ? Math.round(allocatedPaise / Number(event.guests))
      : 0;

  const byCategory = Object.entries(metrics?.byCategory || {}).map(([category, paise]) => ({
    category,
    amountPaise: paise,
    amountInr: fromPaise(paise),
    percentOfBudget: availablePaise > 0 ? Math.round((paise / availablePaise) * 1000) / 10 : 0,
    percentOfAllocated: allocatedPaise > 0 ? Math.round((paise / allocatedPaise) * 1000) / 10 : 0,
  }));

  // Documented, deterministic Event Readiness criteria (6 objective checks — never an arbitrary AI confidence score)
  const aiBlockingRemaining = (metrics?.aiIssues || []).some((i) => i.blocksApproval);
  const criteria = [
    {
      id: 'brief-confirmed',
      label: 'Event brief confirmed with all 4 required fields valid',
      passed:
        Boolean(event.briefConfirmed) &&
        Object.values(event.fieldStates).every(
          (s) => s.status === FIELD_STATES.CONFIRMED || s.status === FIELD_STATES.VALID
        ),
    },
    {
      id: 'budget-ceiling',
      label: 'Budget arithmetic valid and within ceiling',
      passed:
        Boolean(plan) &&
        !findings.some((f) => f.severity === SEVERITIES.BLOCKING && f.section === 'budget'),
    },
    {
      id: 'contingency-present',
      label: 'Contingency reserve >= 5% of total budget',
      passed: Boolean(plan) && availablePaise > 0 && contingencyPaise / availablePaise >= 0.05,
    },
    {
      id: 'schedule-conflict-free',
      label: 'Schedule chronological with zero conflicts',
      passed:
        Boolean(plan) &&
        !findings.some((f) => f.severity === SEVERITIES.BLOCKING && f.section === 'schedule'),
    },
    {
      id: 'checklist-valid',
      label: 'Phased checklist valid with owners and acyclic dependencies',
      passed:
        Boolean(plan) &&
        !findings.some((f) => f.severity === SEVERITIES.BLOCKING && f.section === 'checklist'),
    },
    {
      id: 'review-current',
      label: 'Review current (not manually stale and no unresolved AI blockers)',
      passed: Boolean(plan) && !metrics?.edited && !aiBlockingRemaining && blockingCount === 0,
    },
  ];

  const passedCount = criteria.filter((c) => c.passed).length;
  let readinessStatus = 'Needs attention';
  if (!plan) readinessStatus = 'Not generated';
  else if (blockingCount > 0 || aiBlockingRemaining) readinessStatus = 'Blocked';
  else if (metrics?.edited) readinessStatus = 'Needs re-review';
  else if (passedCount === criteria.length && warningCount === 0)
    readinessStatus = 'Ready to execute';
  else if (passedCount >= 5) readinessStatus = 'Ready with minor notes';

  return {
    valid: blockingCount === 0,
    findings,
    blockingCount,
    warningCount,
    infoCount,
    budgetSummary: {
      availablePaise,
      allocatedPaise,
      remainingPaise,
      contingencyPaise,
      contingencyPercent:
        availablePaise > 0 ? Math.round((contingencyPaise / availablePaise) * 1000) / 10 : 0,
      perGuestPaise,
      byCategory,
    },
    scheduleSummary: {
      itemCount: Array.isArray(plan?.schedule) ? plan.schedule.length : 0,
      startTime: metrics?.scheduleStart || '',
      endTime: metrics?.scheduleEnd || '',
      totalMinutes: metrics?.totalScheduleMinutes || 0,
      conflictCount: metrics?.conflictCount || 0,
    },
    readiness: {
      status: readinessStatus,
      score: passedCount,
      maxScore: criteria.length,
      criteria,
    },
  };
}
