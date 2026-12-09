import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanEventBrief } from '../../shared/event-schema.mjs';
import {
  computeLineTotalPaise,
  formatINR,
  formatINRAscii,
  fromPaise,
  sumBudgetPaise,
  toPaise,
} from '../../shared/money.mjs';
import { buildDemoWorkhorsePlan } from '../../shared/demo-engine.mjs';
import { validatePlan } from '../../shared/validation.mjs';

const TODAY = '2026-12-09';

test('paise arithmetic avoids floating point drift and formats INR cleanly', () => {
  assert.equal(toPaise(0.1) + toPaise(0.2), 30);
  assert.equal(fromPaise(30), 0.3);
  assert.equal(computeLineTotalPaise(150, 533), 7995000);
  assert.equal(sumBudgetPaise([{ amount: 12000 }, { amount: 8000 }]), 2000000);
  assert.equal(formatINR(80000), '₹80,000');
  assert.equal(formatINRAscii(150000), 'INR 1,50,000');
});

test('validatePlan catches budget overrun, arithmetic mismatch, and missing contingency', () => {
  const event = cleanEventBrief(
    { type: 'Conference', date: '2027-02-10', budget: 50000, guests: 100, briefConfirmed: true },
    { today: TODAY }
  );
  const plan = buildDemoWorkhorsePlan(event, { introduceDefect: false });
  plan.budget[0].amount = 99999; // mismatches unitCost * qty AND exceeds ceiling
  plan.budget = plan.budget.filter((b) => b.category !== 'Contingency');

  const res = validatePlan(plan, event, { today: TODAY });
  const ids = res.findings.map((f) => f.id);
  assert.equal(res.valid, false);
  assert.ok(ids.some((id) => id.startsWith('DET-BUDGET-ARITH')));
  assert.ok(ids.includes('DET-BUDGET-OVERRUN'));
  assert.ok(ids.includes('DET-BUDGET-CONTINGENCY-MISSING'));
});

test('validatePlan emits tight-budget warning for tiny budget and large guests without crashing', () => {
  const event = cleanEventBrief(
    { type: 'Meetup', date: '2027-03-01', budget: 500, guests: 200, briefConfirmed: true },
    { today: TODAY }
  );
  const plan = buildDemoWorkhorsePlan(event, { introduceDefect: false });
  const res = validatePlan(plan, event, { today: TODAY });
  assert.equal(res.valid, true);
  assert.ok(
    res.findings.some((f) => f.id === 'DET-BUDGET-TIGHT-PER-GUEST' && f.severity === 'warning')
  );
});

test('validatePlan catches schedule overlaps, inverted times, and duplicate IDs', () => {
  const event = cleanEventBrief(
    { type: 'Workshop', date: '2027-02-20', budget: 40000, guests: 40, briefConfirmed: true },
    { today: TODAY }
  );
  const plan = buildDemoWorkhorsePlan(event, { introduceDefect: false });
  plan.schedule[1].start = '09:00'; // overlaps slot 0 ending at 09:30
  plan.schedule[2].start = '14:00';
  plan.schedule[2].end = '12:00'; // inverted range
  plan.checklist[1].id = plan.checklist[0].id; // duplicate ID

  const res = validatePlan(plan, event, { today: TODAY });
  const ids = res.findings.map((f) => f.id);
  assert.equal(res.valid, false);
  assert.ok(ids.some((id) => id.startsWith('DET-SCHED-OVERLAP')));
  assert.ok(ids.some((id) => id.startsWith('DET-SCHED-RANGE')));
  assert.ok(ids.some((id) => id.startsWith('DET-ID-DUP')));
});

test('validatePlan catches checklist deadline violations and dependency cycles', () => {
  const event = cleanEventBrief(
    { type: 'Hackathon', date: '2027-02-20', budget: 80000, guests: 150, briefConfirmed: true },
    { today: TODAY }
  );
  const plan = buildDemoWorkhorsePlan(event, { introduceDefect: false });
  plan.checklist[0].deadline = '2027-03-01'; // pre-event task after event date
  plan.checklist[0].dependencyIds = [plan.checklist[1].id];
  plan.checklist[1].dependencyIds = [plan.checklist[0].id];

  const res = validatePlan(plan, event, { today: TODAY });
  const ids = res.findings.map((f) => f.id);
  assert.ok(ids.some((id) => id.startsWith('DET-TASK-DEADLINE-LATE')));
  assert.ok(ids.includes('DET-TASK-DEP-CYCLE'));
});

test('deterministic readiness requires briefConfirmed and penalizes stale manual edits', () => {
  const unconfirmed = cleanEventBrief(
    { type: 'Hackathon', date: '2027-02-20', budget: 80000, guests: 150, briefConfirmed: false },
    { today: TODAY }
  );
  const plan = buildDemoWorkhorsePlan(unconfirmed, { introduceDefect: false });
  const r1 = validatePlan(plan, unconfirmed, { today: TODAY });
  assert.equal(r1.readiness.criteria.find((c) => c.id === 'brief-confirmed')?.passed, false);

  const confirmed = { ...unconfirmed, briefConfirmed: true };
  const r2 = validatePlan(plan, confirmed, { today: TODAY, edited: true });
  assert.equal(r2.readiness.status, 'Needs re-review');
  assert.equal(r2.readiness.criteria.find((c) => c.id === 'review-current')?.passed, false);
});
