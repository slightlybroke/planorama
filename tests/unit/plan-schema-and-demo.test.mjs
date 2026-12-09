import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDemoDevilsAdvocateReview,
  buildDemoMastermindBlueprint,
  buildDemoWorkhorsePlan,
  demoRefinePlan,
} from '../../shared/demo-engine.mjs';
import { cleanEventBrief } from '../../shared/event-schema.mjs';
import {
  normalizeDevilsAdvocateReview,
  normalizeMastermindBlueprint,
  validateStrictWorkhorsePlan,
} from '../../shared/plan-schema.mjs';
import { validatePlan } from '../../shared/validation.mjs';

const TODAY = '2026-12-09';

test('strict schema validators reject malformed AI payloads', () => {
  assert.throws(() => normalizeMastermindBlueprint(null));
  assert.throws(() =>
    normalizeMastermindBlueprint({ summary: 'x', planningSteps: [], acceptanceCriteria: [] })
  );
  assert.throws(() => validateStrictWorkhorsePlan({ budget: [], schedule: [], checklist: [] }));
  assert.throws(() => normalizeDevilsAdvocateReview({ approved: true }));
});

test('demo engine introduces real round-1 defects caught deterministically and repaired in round 2', () => {
  const event = cleanEventBrief(
    {
      type: 'College hackathon',
      date: '2027-02-20',
      budget: 80000,
      guests: 150,
      briefConfirmed: true,
    },
    { today: TODAY }
  );
  const blueprint = normalizeMastermindBlueprint(buildDemoMastermindBlueprint(event));
  assert.ok(blueprint.planningSteps.length >= 3);

  const draft1 = buildDemoWorkhorsePlan(event, { introduceDefect: true });
  const val1 = validatePlan(draft1, event, { today: TODAY });
  const da1 = buildDemoDevilsAdvocateReview(draft1, event, 1);
  assert.equal(val1.valid, false);
  assert.equal(da1.approved, false);

  const draft2 = buildDemoWorkhorsePlan(event, { introduceDefect: false });
  const val2 = validatePlan(draft2, event, { today: TODAY });
  const da2 = buildDemoDevilsAdvocateReview(draft2, event, 2);
  assert.equal(val2.valid, true);
  assert.equal(da2.approved, true);
});

test('demoRefinePlan supports budget reductions, guest scaling, networking, and accessibility', () => {
  const event = cleanEventBrief(
    { type: 'Conference', date: '2027-04-15', budget: 100000, guests: 100, briefConfirmed: true },
    { today: TODAY }
  );
  const basePlan = buildDemoWorkhorsePlan(event, { introduceDefect: false });

  const reduced = demoRefinePlan(basePlan, event, 'Reduce the budget by 15%');
  assert.equal(reduced.event.budget, 85000);
  assert.equal(validatePlan(reduced.plan, reduced.event, { today: TODAY }).valid, true);

  const scaled = demoRefinePlan(basePlan, event, 'Make this suitable for 200 guests');
  assert.equal(scaled.event.guests, 200);
  assert.equal(validatePlan(scaled.plan, scaled.event, { today: TODAY }).valid, true);

  const access = demoRefinePlan(basePlan, event, 'Make the event more accessible');
  assert.ok(access.event.accessibilityNeeds.length > 0);
  assert.ok(access.plan.checklist.some((t) => /step-free|accessible/i.test(t.task)));
});
