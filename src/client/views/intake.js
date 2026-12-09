import { FIELD_STATES } from '../../../shared/constants.mjs';
import {
  getIncompleteFieldDetails,
  isBriefReadyForGeneration,
} from '../../../shared/event-schema.mjs';
import { formatINR } from '../../../shared/money.mjs';
import { el, statusChip } from '../dom.js';

const STATE_BADGE_MAP = {
  [FIELD_STATES.MISSING]: ['Missing', 'muted'],
  [FIELD_STATES.AMBIGUOUS]: ['Ambiguous', 'warn'],
  [FIELD_STATES.INVALID]: ['Invalid', 'danger'],
  [FIELD_STATES.VALID]: ['Valid', 'info'],
  [FIELD_STATES.CONFIRMED]: ['Confirmed', 'ok'],
};

const REQUIRED_INPUT_MAP = [
  ['type', 'field-type', 'state-type', 'err-type', null],
  ['date', 'field-date', 'state-date', 'err-date', 'candidates-date'],
  ['budget', 'field-budget', 'state-budget', 'err-budget', 'candidates-budget'],
  ['guests', 'field-guests', 'state-guests', 'err-guests', 'candidates-guests'],
];

const OPTIONAL_INPUT_MAP = [
  ['name', 'field-name'],
  ['location', 'field-location'],
  ['durationHours', 'field-duration'],
  ['venuePreference', 'field-venue'],
  ['audienceType', 'field-audience'],
  ['dietaryNeeds', 'field-dietary'],
  ['accessibilityNeeds', 'field-accessibility'],
  ['equipmentNeeds', 'field-equipment'],
  ['specialInstructions', 'field-notes'],
];

export function renderIntakeView({ record, busy, onSelectCandidate }) {
  const event = record.event;

  // 1. Chat log
  const chatLog = document.getElementById('chat-log');
  if (chatLog) {
    chatLog.replaceChildren();
    for (const msg of record.chat) {
      chatLog.append(
        el('div', {
          className: `chat-bubble${msg.role === 'user' ? ' is-user' : ''}`,
          text: msg.text,
        })
      );
    }
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  // 2. Required fields, states, error messages, and ambiguity candidate chips
  for (const [field, inputId, badgeId, errId, candId] of REQUIRED_INPUT_MAP) {
    const input = document.getElementById(inputId);
    const badge = document.getElementById(badgeId);
    const errEl = document.getElementById(errId);
    const candWrap = candId ? document.getElementById(candId) : null;
    const state = event.fieldStates?.[field] || {
      status: FIELD_STATES.MISSING,
      reason: '',
      candidates: [],
    };

    if (input && document.activeElement !== input) {
      input.value = event[field] !== undefined && event[field] !== null ? String(event[field]) : '';
    }
    if (input) {
      const isBad =
        state.status === FIELD_STATES.INVALID || state.status === FIELD_STATES.AMBIGUOUS;
      input.classList.toggle('is-invalid', isBad);
      input.setAttribute('aria-invalid', isBad ? 'true' : 'false');
    }

    if (badge) {
      const [label, tone] = STATE_BADGE_MAP[state.status] || STATE_BADGE_MAP[FIELD_STATES.MISSING];
      const next = statusChip(label, tone);
      badge.className = next.className;
      badge.textContent = next.textContent;
    }

    if (errEl) {
      const showReason =
        (state.status === FIELD_STATES.INVALID || state.status === FIELD_STATES.AMBIGUOUS) &&
        state.reason;
      errEl.hidden = !showReason;
      errEl.textContent = showReason ? state.reason : '';
    }

    if (candWrap) {
      candWrap.replaceChildren();
      const hasCandidates =
        state.status === FIELD_STATES.AMBIGUOUS &&
        Array.isArray(state.candidates) &&
        state.candidates.length;
      candWrap.hidden = !hasCandidates;
      if (hasCandidates) {
        for (const cand of state.candidates) {
          const display =
            field === 'budget' ? formatINR(cand) : field === 'guests' ? `${cand} guests` : cand;
          candWrap.append(
            el('button', {
              type: 'button',
              className: 'candidate-chip',
              disabled: busy,
              text: `Use ${display}`,
              onClick: () => onSelectCandidate(field, cand),
            })
          );
        }
      }
    }
  }

  // 3. Optional fields
  for (const [field, inputId] of OPTIONAL_INPUT_MAP) {
    const input = document.getElementById(inputId);
    if (input && document.activeElement !== input) {
      input.value = event[field] !== undefined && event[field] !== null ? String(event[field]) : '';
    }
  }
  const prioritiesInput = document.getElementById('field-priorities');
  if (prioritiesInput && document.activeElement !== prioritiesInput) {
    prioritiesInput.value = Array.isArray(event.priorities) ? event.priorities.join(', ') : '';
  }

  // 4. Progress & confirmation state
  const incomplete = getIncompleteFieldDetails(event);
  const validCount = 4 - incomplete.length;
  const ready = isBriefReadyForGeneration(event);

  const progressText = document.getElementById('progress-text');
  const progressBar = document.getElementById('progress-bar');
  const readyBadge = document.getElementById('brief-ready-badge');
  const guidanceText = document.getElementById('brief-guidance-text');
  const confirmBtn = document.getElementById('confirm-brief-btn');
  const generateBtn = document.getElementById('generate-plan-btn');

  if (progressText) {
    progressText.textContent = `${validCount} of 4 required details valid`;
  }
  if (progressBar) {
    progressBar.value = validCount;
  }
  if (readyBadge) {
    const [label, tone] = ready
      ? ['Confirmed', 'ok']
      : validCount === 4
        ? ['Ready to confirm', 'info']
        : ['Incomplete', 'warn'];
    readyBadge.className = `status-chip chip-${tone}`;
    readyBadge.textContent = label;
  }
  if (guidanceText) {
    if (ready) {
      guidanceText.textContent =
        "Event brief confirmed. Ready to run Mastermind, Workhorse, and Devil's Advocate.";
    } else if (validCount === 4) {
      guidanceText.textContent =
        'All 4 required details look valid. Confirm the brief to unlock agent planning.';
    } else {
      const first = incomplete[0];
      guidanceText.textContent =
        first?.reason ||
        `Complete remaining required fields (${incomplete.map((i) => i.field).join(', ')}).`;
    }
  }
  if (confirmBtn) {
    confirmBtn.disabled = busy || validCount < 4 || ready;
    confirmBtn.textContent = ready ? 'Brief confirmed' : 'Confirm brief';
  }
  if (generateBtn) {
    generateBtn.disabled = busy || !ready;
  }
}
