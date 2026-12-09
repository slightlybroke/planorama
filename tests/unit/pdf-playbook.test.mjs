import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanEventBrief } from '../../shared/event-schema.mjs';
import { buildDemoWorkhorsePlan } from '../../shared/demo-engine.mjs';
import { generatePlaybookPdf } from '../../src/server/pdf/playbook-pdf.mjs';

test('generatePlaybookPdf produces multi-page selectable PDF with repeated headers and no leaked secrets', () => {
  const event = cleanEventBrief({
    type: 'National Student Conference & Research Symposium with Extended Tracks',
    name: 'Global AI & Civic Systems Symposium 2027 — Long Title Wrapping Verification',
    date: '2027-04-18',
    budget: 2500000,
    guests: 600,
    location: 'Bengaluru Convention Center',
    notes: 'Verify secret redaction: AIzaSyTestFakeSecretKey1234567890123',
    briefConfirmed: true,
  });

  const plan = buildDemoWorkhorsePlan(event, { introduceDefect: false });
  // Expand items to force multi-page layout and repeated table headers
  for (let i = 0; i < 18; i++) {
    plan.checklist.push({
      id: `c-extra-${i}`,
      phase: 'before',
      task: `Extended vendor coordination task #${i + 1} covering catering hygiene and accessibility verification`,
      owner: 'Operations',
      priority: 'medium',
      deadline: '2027-04-10',
      dependencyIds: [],
      done: i % 2 === 0,
    });
  }

  const bytes = generatePlaybookPdf({
    event,
    plan,
    mode: 'gemini',
    edited: true,
    generatedAt: '2026-12-09T10:00:00Z',
  });

  const text = bytes.toString('utf8');
  assert.equal(bytes.subarray(0, 8).toString('utf8'), '%PDF-1.4');
  assert.match(text, /%%EOF\s*$/);
  assert.match(text, /planorama\./);
  assert.match(text, /EVENT PLAYBOOK/);
  assert.match(text, /0\.655 0\.773 0\.608 rg/); // Sage petal vector
  assert.match(text, /0\.886 0\.718 0\.463 rg/); // Amber petal vector
  assert.match(text, /0\.427 0\.620 0\.525 rg/); // Jade petal vector
  assert.match(text, /Page 1 of \d+/);
  assert.match(text, /Page 2 of \d+/);
  assert.match(text, /Manually edited/);
  assert.equal(text.includes('AIzaSyTestFakeSecretKey'), false);
});
