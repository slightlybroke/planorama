import { BUDGET_CATEGORIES, CHECKLIST_PHASES } from '../../../shared/constants.mjs';
import { daysUntilDate } from '../../../shared/event-schema.mjs';
import {
  computeLineTotalPaise,
  formatINR,
  formatINRFromPaise,
  fromPaise,
} from '../../../shared/money.mjs';
import { parseTimeMinutes, validatePlan } from '../../../shared/validation.mjs';
import { el, statusChip } from '../dom.js';

function renderOverviewTab({ record, validation }) {
  const e = record.event;
  const p = record.plan;
  const doneCount = p.checklist.filter((c) => c.done).length;
  const daysLeft = daysUntilDate(e.date);
  const countdownText =
    daysLeft === null
      ? 'Date unset'
      : daysLeft === 0
        ? 'Today'
        : `${daysLeft} day${daysLeft === 1 ? '' : 's'} away`;

  const remPaise = validation.budgetSummary.remainingPaise;
  const remFormatted = (remPaise < 0 ? '-' : '') + formatINRFromPaise(Math.abs(remPaise));

  const badges = [];
  if (validation.blockingCount > 0 || (record.aiFindings || []).some((f) => f.blocksApproval)) {
    badges.push(statusChip(`Blocked (${validation.blockingCount} deterministic)`, 'danger'));
  } else if (record.mode === 'demo') {
    badges.push(statusChip('Demo Simulation Validated', 'info'));
  } else {
    badges.push(statusChip('AI Reviewed & Valid', 'ok'));
  }
  if (record.edited) {
    badges.push(statusChip('Manually edited — AI audit stale', 'warn'));
  }

  const kpis = el(
    'div',
    { className: 'kpi-grid' },
    el(
      'div',
      { className: 'kpi-card' },
      el('small', { text: 'Available Budget' }),
      el('strong', { text: formatINR(e.budget) })
    ),
    el(
      'div',
      { className: 'kpi-card' },
      el('small', { text: 'Allocated Total' }),
      el('strong', { text: formatINRFromPaise(validation.budgetSummary.allocatedPaise) })
    ),
    el(
      'div',
      { className: 'kpi-card' },
      el('small', { text: remPaise < 0 ? 'Overrun' : 'Remaining' }),
      el('strong', { className: remPaise < 0 ? 'text-danger' : '', text: remFormatted })
    ),
    el(
      'div',
      { className: 'kpi-card' },
      el('small', { text: 'Checklist Progress' }),
      el('strong', { text: `${doneCount} / ${p.checklist.length}` })
    )
  );

  const readinessCard = el(
    'div',
    { className: 'trace-card mt-3' },
    el(
      'div',
      { className: 'trace-head' },
      el('strong', {
        text: `Deterministic Event Readiness: ${validation.readiness.status} (${validation.readiness.score}/${validation.readiness.maxScore})`,
      }),
      el('div', { className: 'flex-wrap-gap' }, badges)
    ),
    el('p', {
      className: 'trace-meta',
      text: `Event date: ${e.date} (${countdownText}) · ${e.guests} guests · Est. ${formatINRFromPaise(validation.budgetSummary.perGuestPaise)}/guest · Contingency: ${validation.budgetSummary.contingencyPercent}%`,
    }),
    el(
      'ul',
      { className: 'readiness-list' },
      validation.readiness.criteria.map((c) =>
        el(
          'li',
          {},
          statusChip(c.passed ? 'Pass' : 'Pending', c.passed ? 'ok' : 'warn'),
          el('span', { text: c.label })
        )
      )
    )
  );

  const summaryCard = el(
    'div',
    { className: 'trace-card mt-3' },
    el('strong', { text: 'Executive Summary & Contingency Guidance' }),
    el('p', { className: 'trace-meta', text: p.executiveSummary || 'No summary provided.' }),
    p.contingencyRecommendation
      ? el('p', {
          className: 'trace-meta mt-1',
          text: `Contingency note: ${p.contingencyRecommendation}`,
        })
      : null
  );

  return el('div', {}, kpis, readinessCard, summaryCard);
}

function renderAgentsTab({ record }) {
  const trace = Array.isArray(record.trace) ? record.trace : [];
  const header = el(
    'div',
    { className: 'trace-card mb-2' },
    el(
      'div',
      { className: 'trace-head' },
      el('strong', {
        text:
          record.mode === 'gemini'
            ? `Google Gemini Multi-Agent Run (${record.model})`
            : 'Deterministic Demo Simulation Pipeline',
      }),
      statusChip(
        record.approved ? 'Approved' : 'Unresolved blockers',
        record.approved ? 'ok' : 'warn'
      )
    ),
    el('p', {
      className: 'trace-meta',
      text: record.usage
        ? `Total tokens: ${record.usage.totalTokens} (input ${record.usage.inputTokens}, output ${record.usage.outputTokens}${record.usage.thoughtTokens ? `, thought ${record.usage.thoughtTokens}` : ''})`
        : 'Demo simulation uses local deterministic rules (0 API tokens consumed).',
    })
  );

  const list = el('div', { className: 'trace-list' });
  if (!trace.length) {
    list.append(
      el('p', {
        className: 'field-hint',
        text: 'Run the 3-agent planner to inspect step-by-step execution.',
      })
    );
  } else {
    for (const step of trace) {
      const tone =
        step.resolutionStatus === 'approved' ||
        step.resolutionStatus === 'passed' ||
        step.resolutionStatus === 'completed'
          ? 'ok'
          : step.resolutionStatus === 'revision_requested' || step.resolutionStatus === 'failed'
            ? 'danger'
            : 'info';

      const metaBits = [
        step.stage,
        step.iteration > 0 ? `Round ${step.iteration}` : 'Setup',
        step.durationMs ? `${step.durationMs}ms` : null,
        step.usage ? `${step.usage.totalTokens} tokens` : null,
      ].filter(Boolean);

      const findingsList =
        Array.isArray(step.findings) && step.findings.length
          ? el(
              'ul',
              { className: 'trace-findings' },
              step.findings.map((f) => el('li', { text: f }))
            )
          : null;

      list.append(
        el(
          'div',
          { className: 'trace-card' },
          el(
            'div',
            { className: 'trace-head' },
            el('strong', { text: step.agent }),
            statusChip(step.resolutionStatus || step.status, tone)
          ),
          el('p', { className: 'trace-meta', text: metaBits.join(' · ') }),
          el('p', { className: 'mt-1 text-body-sm', text: step.taskSummary }),
          findingsList
        )
      );
    }
  }
  return el('div', {}, header, list);
}

function renderBudgetTab({ record, validation, busy, onMutate }) {
  const p = record.plan;
  const remainingPaise = validation.budgetSummary.remainingPaise;

  const liveSummaryEl = el('div', {
    className: (remainingPaise < 0 ? 'alert-banner' : 'trace-card') + ' mb-2',
  });

  const paintLiveSummary = () => {
    const freshVal = validatePlan(record.plan, record.event, {
      edited: record.edited,
      aiIssues: record.aiFindings,
    });
    const avail = freshVal.budgetSummary.availablePaise;
    const alloc = freshVal.budgetSummary.allocatedPaise;
    const rem = freshVal.budgetSummary.remainingPaise;
    const perGuest = freshVal.budgetSummary.perGuestPaise;
    const contPct = freshVal.budgetSummary.contingencyPercent;

    liveSummaryEl.className = rem < 0 ? 'alert-banner' : 'trace-card';
    liveSummaryEl.replaceChildren(
      el(
        'div',
        { className: 'trace-head' },
        el('strong', {
          text:
            rem < 0
              ? `Budget overrun by ${formatINRFromPaise(Math.abs(rem))}`
              : `Remaining budget: ${formatINRFromPaise(rem)}`,
        }),
        statusChip(
          rem < 0 ? 'Over ceiling' : `Contingency ${contPct}%`,
          rem < 0 ? 'danger' : contPct >= 5 ? 'ok' : 'warn'
        )
      ),
      el('p', {
        className: 'trace-meta',
        text: `Allocated ${formatINRFromPaise(alloc)} of ${formatINRFromPaise(avail)} · Est. ${formatINRFromPaise(perGuest)}/guest · All figures are unverified estimates unless marked Confirmed.`,
      })
    );
  };
  paintLiveSummary();

  // Visual bar chart + accessible table equivalent
  const bars = el('div', { className: 'bar-list', 'aria-hidden': 'true' });
  const catTableRows = [];
  for (const cat of validation.budgetSummary.byCategory) {
    const pct = Math.min(100, Math.max(0, cat.percentOfBudget));
    bars.append(
      el(
        'div',
        { className: 'bar-row' },
        el('span', { text: cat.category }),
        el('progress', { className: 'category-progress', max: '100', value: String(pct) }),
        el('strong', { text: `${formatINRFromPaise(cat.amountPaise)} (${cat.percentOfBudget}%)` })
      )
    );
    catTableRows.push([
      cat.category,
      formatINRFromPaise(cat.amountPaise),
      `${cat.percentOfBudget}%`,
    ]);
  }

  const catDetails = el(
    'details',
    { className: 'optional-details mb-2' },
    el('summary', { text: 'Category allocation summary & accessible data table' }),
    bars,
    el(
      'div',
      {
        className: 'table-wrapper',
        tabindex: '0',
        role: 'region',
        'aria-label': 'Budget category breakdown table',
      },
      el(
        'table',
        { className: 'data-table' },
        el('caption', { className: 'visually-hidden', text: 'Budget totals by category' }),
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            ['Category', 'Total INR', '% of Budget'].map((h) => el('th', { scope: 'col', text: h }))
          )
        ),
        el(
          'tbody',
          {},
          catTableRows.map((r) =>
            el(
              'tr',
              {},
              r.map((c) => el('td', { text: c }))
            )
          )
        )
      )
    )
  );

  // Editable line items table
  const tbody = el('tbody');
  p.budget.forEach((item, idx) => {
    const qtyInput = el('input', {
      type: 'number',
      min: '1',
      step: '1',
      disabled: busy,
      value: String(item.quantity ?? 1),
      'aria-label': `Quantity for ${item.name || 'item'}`,
      onInput: (ev) => {
        const q = Math.max(0, Number(ev.target.value) || 0);
        item.quantity = q;
        item.amount = fromPaise(computeLineTotalPaise(q, item.unitCost));
        onMutate({ invalidateReview: true, rerender: false });
        totalCell.textContent = formatINR(item.amount);
        paintLiveSummary();
      },
      onChange: () => onMutate({ invalidateReview: true, rerender: true }),
    });

    const unitInput = el('input', {
      type: 'number',
      min: '0',
      step: '1',
      disabled: busy,
      value: String(item.unitCost ?? item.amount ?? 0),
      'aria-label': `Unit cost INR for ${item.name || 'item'}`,
      onInput: (ev) => {
        const u = Math.max(0, Number(ev.target.value) || 0);
        item.unitCost = u;
        item.amount = fromPaise(computeLineTotalPaise(item.quantity ?? 1, u));
        onMutate({ invalidateReview: true, rerender: false });
        totalCell.textContent = formatINR(item.amount);
        paintLiveSummary();
      },
      onChange: () => onMutate({ invalidateReview: true, rerender: true }),
    });

    const totalCell = el('td', { 'data-label': 'Total', text: formatINR(item.amount) });

    const catSelect = el(
      'select',
      {
        disabled: busy,
        'aria-label': `Category for ${item.name || 'item'}`,
        onChange: (ev) => {
          item.category = ev.target.value;
          onMutate({ invalidateReview: true, rerender: true });
        },
      },
      BUDGET_CATEGORIES.map((c) =>
        el('option', { value: c, text: c, selected: item.category === c })
      )
    );

    const statusSelect = el(
      'select',
      {
        disabled: busy,
        'aria-label': `Quote status for ${item.name || 'item'}`,
        onChange: (ev) => {
          item.status = ev.target.value;
          onMutate({ invalidateReview: true, rerender: true });
        },
      },
      [
        el('option', {
          value: 'estimated',
          text: 'Estimated',
          selected: item.status !== 'confirmed',
        }),
        el('option', {
          value: 'confirmed',
          text: 'Confirmed',
          selected: item.status === 'confirmed',
        }),
      ]
    );

    tbody.append(
      el(
        'tr',
        {},
        el('td', { 'data-label': 'Category' }, catSelect),
        el(
          'td',
          { 'data-label': 'Item' },
          el('input', {
            type: 'text',
            disabled: busy,
            value: item.name || '',
            'aria-label': 'Expense item name',
            onInput: (ev) => {
              item.name = ev.target.value;
              onMutate({ invalidateReview: true, rerender: false });
            },
          })
        ),
        el('td', { 'data-label': 'Qty' }, qtyInput),
        el('td', { 'data-label': 'Unit Cost (INR)' }, unitInput),
        totalCell,
        el('td', { 'data-label': 'Status' }, statusSelect),
        el(
          'td',
          { 'data-label': 'Remove' },
          el('button', {
            type: 'button',
            className: 'btn btn-danger btn-sm',
            disabled: busy,
            text: 'Remove',
            'aria-label': `Remove budget item ${item.name || idx + 1}`,
            onClick: () => {
              p.budget.splice(idx, 1);
              onMutate({ invalidateReview: true, rerender: true });
            },
          })
        )
      )
    );
  });

  const tableWrap = el(
    'div',
    {
      className: 'table-wrapper',
      tabindex: '0',
      role: 'region',
      'aria-label': 'Editable budget items',
    },
    el(
      'table',
      { className: 'data-table responsive-edit-table' },
      el('caption', { className: 'visually-hidden', text: 'Itemized budget planner' }),
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          ['Category', 'Item', 'Qty', 'Unit INR', 'Total', 'Quote', 'Action'].map((h) =>
            el('th', { scope: 'col', text: h })
          )
        )
      ),
      tbody
    )
  );

  const addBtn = el('button', {
    type: 'button',
    className: 'btn btn-secondary btn-sm mt-2',
    disabled: busy,
    text: '+ Add expense item',
    onClick: () => {
      p.budget.push({
        id: `b-${Date.now().toString(36)}`,
        category: 'Staffing & Operations',
        name: 'New expense item',
        quantity: 1,
        unitCost: 0,
        amount: 0,
        status: 'estimated',
        notes: '',
      });
      onMutate({ invalidateReview: true, rerender: true });
    },
  });

  return el('div', {}, liveSummaryEl, catDetails, tableWrap, addBtn);
}

function renderScheduleTab({ record, validation, busy, onMutate }) {
  const p = record.plan;
  const conflictFindings = validation.findings.filter(
    (f) => f.section === 'schedule' && f.blocksApproval
  );
  const banner = conflictFindings.length
    ? el(
        'div',
        { className: 'alert-banner' },
        el('strong', { text: `${conflictFindings.length} schedule conflict(s) detected:` }),
        el(
          'ul',
          { className: 'list-tight' },
          conflictFindings.map((f) => el('li', { text: `${f.message} (${f.evidence})` }))
        )
      )
    : null;

  const tbody = el('tbody');
  let prevEnd = -1;

  p.schedule.forEach((slot, idx) => {
    const startMin = parseTimeMinutes(slot.start);
    const endMin = parseTimeMinutes(slot.end);
    const isConflict =
      !Number.isFinite(startMin) ||
      !Number.isFinite(endMin) ||
      endMin <= startMin ||
      (prevEnd >= 0 && startMin < prevEnd);
    if (Number.isFinite(endMin) && endMin > prevEnd) prevEnd = endMin;

    const durLabel =
      Number.isFinite(startMin) && Number.isFinite(endMin) && endMin > startMin
        ? `${endMin - startMin} min`
        : 'Invalid';

    const kindSelect = el(
      'select',
      {
        disabled: busy,
        'aria-label': `Type for ${slot.title || 'activity'}`,
        onChange: (ev) => {
          slot.kind = ev.target.value;
          onMutate({ invalidateReview: true, rerender: true });
        },
      },
      ['setup', 'session', 'break', 'transition', 'cleanup'].map((k) =>
        el('option', { value: k, text: k, selected: slot.kind === k })
      )
    );

    tbody.append(
      el(
        'tr',
        { className: isConflict ? 'has-conflict' : '' },
        el(
          'td',
          { 'data-label': 'Start' },
          el('input', {
            type: 'time',
            disabled: busy,
            value: slot.start || '',
            'aria-label': `Start time for ${slot.title || idx + 1}`,
            onChange: (ev) => {
              slot.start = ev.target.value;
              onMutate({ invalidateReview: true, rerender: true });
            },
          })
        ),
        el(
          'td',
          { 'data-label': 'End' },
          el('input', {
            type: 'time',
            disabled: busy,
            value: slot.end || '',
            'aria-label': `End time for ${slot.title || idx + 1}`,
            onChange: (ev) => {
              slot.end = ev.target.value;
              onMutate({ invalidateReview: true, rerender: true });
            },
          })
        ),
        el('td', { 'data-label': 'Duration', text: durLabel }),
        el('td', { 'data-label': 'Type' }, kindSelect),
        el(
          'td',
          { 'data-label': 'Activity' },
          el('input', {
            type: 'text',
            disabled: busy,
            value: slot.title || '',
            'aria-label': 'Activity title',
            onInput: (ev) => {
              slot.title = ev.target.value;
              onMutate({ invalidateReview: true, rerender: false });
            },
          })
        ),
        el(
          'td',
          { 'data-label': 'Owner' },
          el('input', {
            type: 'text',
            disabled: busy,
            value: slot.owner || '',
            'aria-label': 'Activity owner',
            onInput: (ev) => {
              slot.owner = ev.target.value;
              onMutate({ invalidateReview: true, rerender: false });
            },
          })
        ),
        el(
          'td',
          { 'data-label': 'Location' },
          el('input', {
            type: 'text',
            disabled: busy,
            value: slot.location || '',
            'aria-label': 'Activity location',
            onInput: (ev) => {
              slot.location = ev.target.value;
              onMutate({ invalidateReview: true, rerender: false });
            },
          })
        ),
        el(
          'td',
          { 'data-label': 'Action' },
          el('button', {
            type: 'button',
            className: 'btn btn-danger btn-sm',
            disabled: busy,
            text: 'Remove',
            'aria-label': `Remove schedule activity ${slot.title || idx + 1}`,
            onClick: () => {
              p.schedule.splice(idx, 1);
              onMutate({ invalidateReview: true, rerender: true });
            },
          })
        )
      )
    );
  });

  const actions = el(
    'div',
    { className: 'brief-actions mt-2' },
    el('button', {
      type: 'button',
      className: 'btn btn-secondary btn-sm',
      disabled: busy,
      text: '+ Add activity',
      onClick: () => {
        p.schedule.push({
          id: `s-${Date.now().toString(36)}`,
          start: '18:15',
          end: '19:00',
          title: 'New activity',
          description: '',
          owner: 'Organizer',
          location: 'Main Hall',
          kind: 'session',
        });
        onMutate({ invalidateReview: true, rerender: true });
      },
    }),
    el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-sm',
      disabled: busy,
      text: 'Sort chronologically',
      onClick: () => {
        p.schedule.sort(
          (a, b) => (parseTimeMinutes(a.start) || 0) - (parseTimeMinutes(b.start) || 0)
        );
        onMutate({ invalidateReview: true, rerender: true });
      },
    })
  );

  return el(
    'div',
    {},
    banner,
    el(
      'div',
      {
        className: 'table-wrapper',
        tabindex: '0',
        role: 'region',
        'aria-label': 'Event schedule run-of-show',
      },
      el(
        'table',
        { className: 'data-table responsive-edit-table' },
        el('caption', { className: 'visually-hidden', text: 'Chronological schedule' }),
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            ['Start', 'End', 'Dur', 'Type', 'Activity', 'Owner', 'Location', 'Action'].map((h) =>
              el('th', { scope: 'col', text: h })
            )
          )
        ),
        tbody
      )
    ),
    actions
  );
}

function renderChecklistTab({ record, busy, checklistState, onFilterChange, onMutate }) {
  const p = record.plan;
  const doneCount = p.checklist.filter((c) => c.done).length;

  const controls = el(
    'div',
    { className: 'studio-status-bar' },
    el(
      'div',
      { className: 'voice-controls' },
      el('label', {
        htmlFor: 'chk-phase-filter',
        className: 'visually-hidden',
        text: 'Filter by phase',
      }),
      el(
        'select',
        {
          id: 'chk-phase-filter',
          className: 'select-auto',
          onChange: (ev) => onFilterChange({ phase: ev.target.value }),
        },
        [
          el('option', {
            value: 'all',
            text: 'All phases',
            selected: checklistState.phase === 'all',
          }),
          ...CHECKLIST_PHASES.map((ph) =>
            el('option', { value: ph.id, text: ph.label, selected: checklistState.phase === ph.id })
          ),
        ]
      ),
      el('label', { htmlFor: 'chk-sort', className: 'visually-hidden', text: 'Sort checklist' }),
      el(
        'select',
        {
          id: 'chk-sort',
          className: 'select-auto',
          onChange: (ev) => onFilterChange({ sort: ev.target.value }),
        },
        [
          el('option', {
            value: 'default',
            text: 'Default order',
            selected: checklistState.sort === 'default',
          }),
          el('option', {
            value: 'priority',
            text: 'Priority (High first)',
            selected: checklistState.sort === 'priority',
          }),
          el('option', {
            value: 'deadline',
            text: 'Deadline (Earliest)',
            selected: checklistState.sort === 'deadline',
          }),
        ]
      )
    ),
    el('span', {
      className: 'field-hint',
      text: `${doneCount} of ${p.checklist.length} tasks complete`,
    })
  );

  const prioRank = { high: 0, medium: 1, low: 2 };
  const visible = p.checklist
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => checklistState.phase === 'all' || item.phase === checklistState.phase);

  if (checklistState.sort === 'priority') {
    visible.sort((a, b) => (prioRank[a.item.priority] ?? 1) - (prioRank[b.item.priority] ?? 1));
  } else if (checklistState.sort === 'deadline') {
    visible.sort((a, b) =>
      String(a.item.deadline || '9999').localeCompare(String(b.item.deadline || '9999'))
    );
  }

  const tbody = el('tbody');
  for (const { item, idx } of visible) {
    const phaseSelect = el(
      'select',
      {
        disabled: busy,
        'aria-label': `Phase for ${item.task || 'task'}`,
        onChange: (ev) => {
          item.phase = ev.target.value;
          onMutate({ invalidateReview: true, rerender: true });
        },
      },
      CHECKLIST_PHASES.map((ph) =>
        el('option', { value: ph.id, text: ph.label, selected: item.phase === ph.id })
      )
    );

    const prioSelect = el(
      'select',
      {
        disabled: busy,
        'aria-label': `Priority for ${item.task || 'task'}`,
        onChange: (ev) => {
          item.priority = ev.target.value;
          onMutate({ invalidateReview: true, rerender: true });
        },
      },
      ['high', 'medium', 'low'].map((pr) =>
        el('option', { value: pr, text: pr, selected: item.priority === pr })
      )
    );

    tbody.append(
      el(
        'tr',
        {},
        el(
          'td',
          { 'data-label': 'Done' },
          el('input', {
            type: 'checkbox',
            disabled: busy,
            checked: Boolean(item.done),
            'aria-label': `Mark complete: ${item.task}`,
            onChange: (ev) => {
              item.done = ev.target.checked;
              onMutate({ invalidateReview: false, rerender: true });
            },
          })
        ),
        el('td', { 'data-label': 'Phase' }, phaseSelect),
        el('td', { 'data-label': 'Priority' }, prioSelect),
        el(
          'td',
          { 'data-label': 'Task' },
          el('input', {
            type: 'text',
            disabled: busy,
            value: item.task || '',
            'aria-label': 'Task description',
            onInput: (ev) => {
              item.task = ev.target.value;
              onMutate({ invalidateReview: true, rerender: false });
            },
          })
        ),
        el(
          'td',
          { 'data-label': 'Owner' },
          el('input', {
            type: 'text',
            disabled: busy,
            value: item.owner || '',
            'aria-label': 'Task owner',
            onInput: (ev) => {
              item.owner = ev.target.value;
              onMutate({ invalidateReview: true, rerender: false });
            },
          })
        ),
        el(
          'td',
          { 'data-label': 'Deadline' },
          el('input', {
            type: 'date',
            disabled: busy,
            value: item.deadline || '',
            'aria-label': 'Task deadline',
            onChange: (ev) => {
              item.deadline = ev.target.value;
              onMutate({ invalidateReview: true, rerender: true });
            },
          })
        ),
        el(
          'td',
          { 'data-label': 'Action' },
          el('button', {
            type: 'button',
            className: 'btn btn-danger btn-sm',
            disabled: busy,
            text: 'Remove',
            'aria-label': `Remove task ${item.task || idx + 1}`,
            onClick: () => {
              p.checklist.splice(idx, 1);
              onMutate({ invalidateReview: true, rerender: true });
            },
          })
        )
      )
    );
  }

  return el(
    'div',
    {},
    controls,
    el(
      'div',
      {
        className: 'table-wrapper',
        tabindex: '0',
        role: 'region',
        'aria-label': 'Action checklist',
      },
      el(
        'table',
        { className: 'data-table responsive-edit-table' },
        el('caption', { className: 'visually-hidden', text: 'Phased event action checklist' }),
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            ['Done', 'Phase', 'Priority', 'Task', 'Owner', 'Deadline', 'Action'].map((h) =>
              el('th', { scope: 'col', text: h })
            )
          )
        ),
        tbody
      )
    ),
    el('button', {
      type: 'button',
      className: 'btn btn-secondary btn-sm mt-2',
      disabled: busy,
      text: '+ Add checklist task',
      onClick: () => {
        p.checklist.push({
          id: `c-${Date.now().toString(36)}`,
          phase: checklistState.phase === 'all' ? 'before' : checklistState.phase,
          task: 'New action task',
          owner: 'Organizer',
          priority: 'medium',
          deadline: record.event.date || '',
          dependencyIds: [],
          done: false,
        });
        onMutate({ invalidateReview: true, rerender: true });
      },
    })
  );
}

function renderRisksTab({ record, validation, busy, onMutate, onRerunAudit }) {
  const p = record.plan;

  // 1. Deterministic findings (cannot be dismissed manually; resolved only by fixing the plan)
  const detList = el('div', { className: 'trace-list' });
  if (!validation.findings.length) {
    detList.append(
      el('p', { className: 'field-hint', text: 'No deterministic errors or warnings detected.' })
    );
  } else {
    for (const f of validation.findings) {
      const tone =
        f.severity === 'blocking' ? 'danger' : f.severity === 'warning' ? 'warn' : 'info';
      detList.append(
        el(
          'div',
          { className: 'trace-card' },
          el(
            'div',
            { className: 'trace-head' },
            el('strong', { text: `${f.id} · ${f.message}` }),
            statusChip(`${f.severity} (Deterministic)`, tone)
          ),
          f.evidence ? el('p', { className: 'trace-meta', text: `Evidence: ${f.evidence}` }) : null,
          f.recommendation
            ? el('p', { className: 'trace-meta', text: `Fix: ${f.recommendation}` })
            : null
        )
      );
    }
  }

  // 2. Devil's Advocate AI findings
  const aiFindings = Array.isArray(record.aiFindings) ? record.aiFindings : [];
  const aiList = el('div', { className: 'trace-list' });
  if (!aiFindings.length) {
    aiList.append(
      el('p', { className: 'field-hint', text: 'No open AI auditor findings recorded.' })
    );
  } else {
    for (const f of aiFindings) {
      const tone = f.blocksApproval ? 'danger' : f.severity === 'warning' ? 'warn' : 'info';
      aiList.append(
        el(
          'div',
          { className: 'trace-card' },
          el(
            'div',
            { className: 'trace-head' },
            el('strong', { text: `[${f.section}] ${f.explanation}` }),
            statusChip(f.blocksApproval ? 'Blocking' : f.severity, tone)
          ),
          f.evidence ? el('p', { className: 'trace-meta', text: `Evidence: ${f.evidence}` }) : null,
          f.recommendedCorrection
            ? el('p', {
                className: 'trace-meta',
                text: `Recommended correction: ${f.recommendedCorrection}`,
              })
            : null
        )
      );
    }
  }

  // 3. Risk register with manual acknowledgment
  const riskList = el('div', { className: 'trace-list' });
  for (const r of p.risks) {
    riskList.append(
      el(
        'div',
        { className: 'trace-card' },
        el(
          'div',
          { className: 'trace-head' },
          el('strong', { text: `${r.category || 'Operations'}: ${r.description}` }),
          statusChip(
            r.addressed ? 'Acknowledged' : `${r.severity} risk`,
            r.addressed ? 'ok' : r.severity === 'high' ? 'danger' : 'warn'
          )
        ),
        el('p', { className: 'trace-meta', text: `Mitigation: ${r.mitigation}` }),
        el(
          'label',
          { className: 'inline-check-label' },
          el('input', {
            type: 'checkbox',
            disabled: busy,
            checked: Boolean(r.addressed),
            onChange: (ev) => {
              r.addressed = ev.target.checked;
              onMutate({ invalidateReview: false, rerender: true });
            },
          }),
          el('span', {
            text: 'Mark risk manually addressed (does not override deterministic validation)',
          })
        )
      )
    );
  }

  // 4. Unconfirmed assumptions
  const assumptionsList = el(
    'ul',
    { className: 'list-tight' },
    (p.assumptions || []).map((a) => el('li', { text: a }))
  );

  return el(
    'div',
    { className: 'stack-md' },
    el(
      'div',
      { className: 'studio-status-bar' },
      el('strong', { text: 'Authoritative Deterministic Findings & AI Audit' }),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        disabled: busy,
        text: 'Re-run AI Audit',
        onClick: onRerunAudit,
      })
    ),
    detList,
    el('h4', { text: "Devil's Advocate Findings" }),
    aiList,
    el('h4', { text: 'Risk Register' }),
    riskList,
    el('h4', { text: 'Unverified Assumptions Requiring Confirmation' }),
    p.assumptions?.length
      ? assumptionsList
      : el('p', { className: 'field-hint', text: 'No assumptions recorded.' })
  );
}

function renderRefineTab({
  record,
  busy,
  refineState,
  onRequestRefine,
  onApplyPreview,
  onDiscardPreview,
}) {
  const presets = [
    'Reduce the budget by 15%',
    'Make this suitable for 200 guests',
    'Add more networking time',
    'Prioritize food and equipment',
    'Make the event more accessible',
  ];

  const inputEl = el('textarea', {
    id: 'refine-input',
    rows: 2,
    disabled: busy,
    value: refineState.instruction || '',
    placeholder:
      'Describe a targeted change (e.g., "Reduce the budget by 15%" or "Add a panel Q&A slot")...',
    onInput: (ev) => {
      refineState.instruction = ev.target.value;
    },
  });

  const presetRow = el(
    'div',
    { className: 'candidate-row mb-2' },
    presets.map((preset) =>
      el('button', {
        type: 'button',
        className: 'candidate-chip',
        disabled: busy,
        text: preset,
        onClick: () => {
          refineState.instruction = preset;
          inputEl.value = preset;
          inputEl.focus();
        },
      })
    )
  );

  let previewBox = null;
  if (refineState.preview) {
    const prevVal = validatePlan(record.plan, record.event);
    const nextVal = refineState.preview.validation;
    const prevAlloc = fromPaise(prevVal.budgetSummary.allocatedPaise);
    const nextAlloc = fromPaise(nextVal.budgetSummary.allocatedPaise);

    previewBox = el(
      'div',
      { className: 'trace-card mt-3 preview-card-accent' },
      el(
        'div',
        { className: 'trace-head' },
        el('strong', { text: 'Proposed Revision Preview (Current plan preserved until applied)' }),
        statusChip(nextVal.readiness.status, nextVal.valid ? 'ok' : 'warn')
      ),
      el('p', { className: 'mt-1', text: refineState.preview.changeSummary }),
      el(
        'ul',
        { className: 'trace-findings' },
        el('li', {
          text: `Budget ceiling: ${formatINR(record.event.budget)} -> ${formatINR(refineState.preview.event.budget)}`,
        }),
        el('li', { text: `Allocated total: ${formatINR(prevAlloc)} -> ${formatINR(nextAlloc)}` }),
        el('li', { text: `Guests: ${record.event.guests} -> ${refineState.preview.event.guests}` }),
        el('li', {
          text: `Schedule slots: ${record.plan.schedule.length} -> ${refineState.preview.plan.schedule.length}`,
        }),
        el('li', {
          text: `Checklist tasks: ${record.plan.checklist.length} -> ${refineState.preview.plan.checklist.length}`,
        })
      ),
      el(
        'div',
        { className: 'brief-actions mt-2' },
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          disabled: busy,
          text: 'Apply proposed changes',
          onClick: onApplyPreview,
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          disabled: busy,
          text: 'Discard preview',
          onClick: onDiscardPreview,
        })
      )
    );
  }

  return el(
    'div',
    {},
    el('p', {
      className: 'field-hint mb-1',
      text: 'Request targeted refinements without losing your existing plan if the request fails.',
    }),
    presetRow,
    el('label', {
      htmlFor: 'refine-input',
      className: 'label-strong',
      text: 'Refinement instruction',
    }),
    inputEl,
    el('button', {
      type: 'button',
      className: 'btn btn-primary mt-2',
      disabled: busy,
      text: 'Preview refinement',
      onClick: () => onRequestRefine(inputEl.value),
    }),
    previewBox
  );
}

export function renderWorkspaceView({
  record,
  activeTab,
  busy,
  checklistState,
  refineState,
  onSelectTab,
  onFilterChange,
  onMutate,
  onRerunAudit,
  onRequestRefine,
  onApplyPreview,
  onDiscardPreview,
}) {
  const wsSection = document.getElementById('plan-workspace');
  const panel = document.getElementById('ws-panel');
  const metaEl = document.getElementById('ws-meta');
  const tablist = document.getElementById('ws-tablist');
  if (!wsSection || !panel || !tablist) return;

  const hasContent = Boolean(record.plan) || record.trace.length > 0 || busy;
  wsSection.hidden = !hasContent;
  if (!hasContent) return;

  const effectiveTab = !record.plan && activeTab !== 'agents' ? 'agents' : activeTab;

  for (const btn of tablist.querySelectorAll('[role="tab"]')) {
    const selected = btn.dataset.tab === effectiveTab;
    btn.disabled = !record.plan && btn.dataset.tab !== 'agents';
    btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    btn.tabIndex = selected ? 0 : -1;
    if (selected) panel.setAttribute('aria-labelledby', btn.id);
  }

  const downloadBtn = document.getElementById('download-pdf-btn');
  const rerunBtn = document.getElementById('rerun-agents-btn');
  if (downloadBtn) downloadBtn.disabled = busy || !record.plan;
  if (rerunBtn) rerunBtn.disabled = busy || !record.plan;

  if (metaEl) {
    metaEl.textContent = record.plan
      ? `${record.event.name || record.event.type} · ${record.event.date} · ${record.event.guests} guests · ${record.mode === 'gemini' ? 'Gemini AI' : 'Demo Simulation'}`
      : 'Agents are collaborating in real time...';
  }

  panel.replaceChildren();
  if (!record.plan || effectiveTab === 'agents') {
    panel.append(renderAgentsTab({ record }));
    return;
  }

  const validation = validatePlan(record.plan, record.event, {
    edited: record.edited,
    aiIssues: record.aiFindings,
  });

  if (effectiveTab === 'overview') panel.append(renderOverviewTab({ record, validation }));
  else if (effectiveTab === 'budget')
    panel.append(renderBudgetTab({ record, validation, busy, onMutate }));
  else if (effectiveTab === 'schedule')
    panel.append(renderScheduleTab({ record, validation, busy, onMutate }));
  else if (effectiveTab === 'checklist') {
    panel.append(renderChecklistTab({ record, busy, checklistState, onFilterChange, onMutate }));
  } else if (effectiveTab === 'risks') {
    panel.append(renderRisksTab({ record, validation, busy, onMutate, onRerunAudit }));
  } else if (effectiveTab === 'refine') {
    panel.append(
      renderRefineTab({
        record,
        busy,
        refineState,
        onRequestRefine,
        onApplyPreview,
        onDiscardPreview,
      })
    );
  } else {
    onSelectTab('overview');
  }
}
