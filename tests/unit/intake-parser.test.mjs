import assert from 'node:assert/strict';
import test from 'node:test';
import { FIELD_STATES } from '../../shared/constants.mjs';
import { cleanEventBrief } from '../../shared/event-schema.mjs';
import { deterministicIntakeTurn, parseSpokenNumber } from '../../shared/intake-parser.mjs';

const TODAY = '2026-12-09';

test('parseSpokenNumber handles Indian scales, decimals, and English number words', () => {
  assert.equal(parseSpokenNumber('eighty thousand'), 80000);
  assert.equal(parseSpokenNumber('one hundred fifty'), 150);
  assert.equal(parseSpokenNumber('2.5 lakh'), 250000);
  assert.equal(parseSpokenNumber('two point five lakh'), 250000);
  assert.equal(parseSpokenNumber('1.25 crore'), 12500000);
  assert.equal(parseSpokenNumber('50k'), 50000);
});

test('multi-turn intake extracts details across turns and asks targeted follow-ups', () => {
  const state = cleanEventBrief({}, { today: TODAY });

  let turn = deterministicIntakeTurn(
    'I want to organize a college hackathon for 150 students.',
    state,
    {
      today: TODAY,
    }
  );
  assert.equal(turn.event.type, 'College hackathon');
  assert.equal(turn.event.guests, 150);
  assert.deepEqual(turn.missing, ['date', 'budget']);
  assert.match(turn.question, /date/i);

  turn = deterministicIntakeTurn('Around eighty thousand rupees.', turn.event, { today: TODAY });
  assert.equal(turn.event.budget, 80000);
  assert.deepEqual(turn.missing, ['date']);

  turn = deterministicIntakeTurn('in 30 days', turn.event, { today: TODAY });
  assert.equal(turn.event.date, '2027-01-08');
  assert.deepEqual(turn.missing, []);
});

test('ambiguous date and range inputs stay ambiguous and provide candidates', () => {
  const base = cleanEventBrief({ type: 'Workshop', budget: 50000, guests: 50 }, { today: TODAY });
  const ambDate = deterministicIntakeTurn('next weekend', base, { today: TODAY });
  assert.equal(ambDate.event.date, '');
  assert.equal(ambDate.event.fieldStates.date.status, FIELD_STATES.AMBIGUOUS);
  assert.equal(ambDate.event.fieldStates.date.candidates.length, 2);

  const ambRange = deterministicIntakeTurn('budget is 50k or 80k', base, { today: TODAY });
  assert.equal(ambRange.event.budget, '');
  assert.equal(ambRange.event.fieldStates.budget.status, FIELD_STATES.AMBIGUOUS);
  assert.deepEqual(ambRange.event.fieldStates.budget.candidates, ['50000', '80000']);
});

test('invalid calendar dates, past dates, zero budgets, and negative guests are flagged invalid', () => {
  const badDate = deterministicIntakeTurn('Date is 2027-02-30', {}, { today: TODAY });
  assert.equal(badDate.event.date, '');
  assert.equal(badDate.event.fieldStates.date.status, FIELD_STATES.INVALID);

  const pastDate = deterministicIntakeTurn('Date is 2023-05-10', {}, { today: TODAY });
  assert.equal(pastDate.event.date, '');
  assert.equal(pastDate.event.fieldStates.date.status, FIELD_STATES.INVALID);

  const zeroBudget = deterministicIntakeTurn('budget is 0 rupees', {}, { today: TODAY });
  assert.equal(zeroBudget.event.budget, '');
  assert.equal(zeroBudget.event.fieldStates.budget.status, FIELD_STATES.INVALID);

  const negGuests = deterministicIntakeTurn('-12 guests', {}, { today: TODAY });
  assert.equal(negGuests.event.guests, '');
  assert.equal(negGuests.event.fieldStates.guests.status, FIELD_STATES.INVALID);
});

test('corrections overwrite previously extracted values cleanly', () => {
  const t1 = deterministicIntakeTurn(
    'Wedding reception for 200 guests on 2027-03-10 with budget 2 lakh rupees',
    {},
    { today: TODAY }
  );
  assert.equal(t1.event.budget, 200000);
  assert.equal(t1.event.guests, 200);

  const t2 = deterministicIntakeTurn('Actually make it 250 guests and budget 2.5 lakh', t1.event, {
    today: TODAY,
  });
  assert.equal(t2.event.guests, 250);
  assert.equal(t2.event.budget, 250000);
});
