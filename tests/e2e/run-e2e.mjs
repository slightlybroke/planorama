import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright-core';
import { createPlanoramaServer } from '../../src/server/app.mjs';

const ROOT = process.cwd();
const SCREENSHOTS_DIR = path.join(ROOT, 'docs', 'screenshots');
mkdirSync(SCREENSHOTS_DIR, { recursive: true });

function findBrowserExecutable() {
  if (process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH)) {
    return process.env.CHROMIUM_PATH;
  }
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => existsSync(p));
}

async function main() {
  const { server } = createPlanoramaServer({
    config: {
      port: 0,
      host: '127.0.0.1',
      serverApiKey: '',
      rateLimitMaxRequests: 500,
      rateLimitAiMaxRequests: 200,
    },
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const exe = findBrowserExecutable();
  let browser;
  if (exe) {
    browser = await chromium.launch({ executablePath: exe, headless: true });
  } else {
    try {
      browser = await chromium.launch({ headless: true });
    } catch {
      browser = await chromium.launch({ channel: 'chrome', headless: true });
    }
  }

  const consoleErrors = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Landing page & showcase tabs
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('h1');
    const title = await page.title();
    assert.match(title, /Planorama/);

    // Capture desktop landing screenshot
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-landing.png') });

    // Showcase tab keyboard navigation check
    await page.focus('#sc-tab-collab');
    await page.keyboard.press('ArrowRight');
    const selectedBudgetTab = await page.getAttribute('#sc-tab-budget', 'aria-selected');
    assert.equal(selectedBudgetTab, 'true');

    // Run axe accessibility check on initial landing + workspace
    const axeLanding = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    assert.equal(
      axeLanding.violations.length,
      0,
      `Axe landing violations: ${JSON.stringify(axeLanding.violations, null, 2)}`
    );

    // 2. Incomplete conversational input
    await page.fill('#intake-reply', 'I want to organize a college hackathon for 150 students');
    await page.click('#intake-send-btn');
    await page.waitForFunction(
      () => document.getElementById('field-type')?.value === 'College hackathon'
    );
    assert.equal(await page.inputValue('#field-guests'), '150');
    assert.equal(await page.isDisabled('#generate-plan-btn'), true);
    await page.locator('#workspace').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-intake.png') });

    // 3. Ambiguous date expression keeps date empty and generation disabled
    await page.fill('#intake-reply', 'next weekend');
    await page.click('#intake-send-btn');
    await page.waitForFunction(
      () => document.getElementById('state-date')?.textContent === 'Ambiguous'
    );
    assert.equal(await page.isDisabled('#generate-plan-btn'), true);

    // 4. Complete follow-up replies & explicit brief confirmation
    await page.fill('#intake-reply', 'eighty thousand rupees');
    await page.click('#intake-send-btn');
    await page.waitForFunction(() => document.getElementById('field-budget')?.value === '80000');

    await page.fill('#intake-reply', '2027-02-20');
    await page.click('#intake-send-btn');
    await page.waitForFunction(() => document.getElementById('field-date')?.value === '2027-02-20');

    await page.click('#confirm-brief-btn');
    await page.waitForFunction(() => !document.getElementById('generate-plan-btn')?.disabled);

    // 5. Run 3-Agent Planners & inspect visible agent trace
    await page.click('#generate-plan-btn');
    await page.waitForSelector('#plan-workspace:not([hidden])');
    await page.waitForFunction(
      () => document.getElementById('ws-tab-overview')?.getAttribute('aria-selected') === 'true'
    );

    // Inspect Agent Activity tab for Mastermind, Workhorse, and Devil's Advocate rejection + Round 2 approval
    await page.click('#ws-tab-agents');
    const traceText = await page.textContent('#ws-panel');
    assert.match(traceText, /Mastermind/);
    assert.match(traceText, /Workhorse/);
    assert.match(traceText, /Devil's Advocate/);
    assert.match(traceText, /revision_requested/);
    assert.match(traceText, /approved/);
    await page.locator('#plan-workspace').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-agents.png') });

    // Switch back to Overview and capture desktop workspace screenshot
    await page.click('#ws-tab-overview');
    await page.locator('#plan-workspace').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-workspace.png') });

    // 6. Manual budget editing & immediate overrun calculation
    await page.click('#ws-tab-budget');
    await page.locator('#plan-workspace').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-budget.png') });
    const unitInput = page
      .locator('#ws-panel .responsive-edit-table tbody tr')
      .first()
      .locator('input[aria-label*="Unit cost"]');
    await unitInput.fill('90000');
    await unitInput.dispatchEvent('change');
    const budgetBanner = await page.textContent('#ws-panel');
    assert.match(budgetBanner, /Budget overrun/i);

    // Confirm Overview marks review stale
    await page.click('#ws-tab-overview');
    assert.match(await page.textContent('#ws-panel'), /Manually edited/);

    // 7. Immediate schedule conflict detection
    await page.click('#ws-tab-schedule');
    const secondStart = page
      .locator('#ws-panel .responsive-edit-table tbody tr')
      .nth(1)
      .locator('input[type="time"]')
      .first();
    await secondStart.fill('08:45');
    await secondStart.dispatchEvent('change');
    assert.match(await page.textContent('#ws-panel'), /schedule conflict/i);

    // 8. Checklist completion
    await page.click('#ws-tab-checklist');
    const firstCheck = page
      .locator('#ws-panel .responsive-edit-table tbody tr')
      .first()
      .locator('input[type="checkbox"]');
    await firstCheck.check();
    assert.match(await page.textContent('#ws-panel'), /1 of \d+ tasks complete/);

    // 9. Refresh & restore saved event
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#plan-workspace:not([hidden])');
    assert.equal(await page.inputValue('#field-budget'), '80000');
    await page.click('#ws-tab-checklist');
    assert.match(await page.textContent('#ws-panel'), /1 of \d+ tasks complete/);

    // 10. PDF Download
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#download-pdf-btn'),
    ]);
    const pdfPath = await download.path();
    const pdfBytes = readFileSync(pdfPath);
    assert.equal(pdfBytes.subarray(0, 8).toString('utf8'), '%PDF-1.4');

    // 11. Keyboard-only modal dialog open, key visibility toggle, Escape close
    await page.focus('#open-settings-btn');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#settings-dialog[open]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#settings-dialog', { state: 'hidden' });

    // Run axe on full populated workspace
    await page.click('#ws-tab-overview');
    const axeWorkspace = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    assert.equal(
      axeWorkspace.violations.length,
      0,
      `Axe workspace violations: ${JSON.stringify(axeWorkspace.violations, null, 2)}`
    );

    // 12. Mobile viewport layout & 320px reflow check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#plan-workspace').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'mobile-workspace.png') });
    const overflow390 = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    assert.equal(overflow390, false, 'Horizontal page overflow detected at 390px');

    await page.setViewportSize({ width: 320, height: 640 });
    const overflow320Info = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const offenders = [];
      for (const node of document.querySelectorAll('*')) {
        const r = node.getBoundingClientRect();
        if (r.right > vw + 1) {
          offenders.push(
            `${node.tagName.toLowerCase()}#${node.id}.${node.className}: right=${Math.round(r.right)} > ${vw}`
          );
          if (offenders.length >= 6) break;
        }
      }
      return { overflow: document.documentElement.scrollWidth > vw, offenders };
    });
    assert.equal(
      overflow320Info.overflow,
      false,
      `Horizontal page overflow detected at 320px: ${overflow320Info.offenders.join(' | ')}`
    );

    // 13. Edge case: tiny budget (100) + large guests (5000) works cleanly
    await page.click('#new-event-btn');
    await page.fill('#field-type', 'Community assembly');
    await page.fill('#field-date', '2027-06-15');
    await page.fill('#field-budget', '100');
    await page.fill('#field-guests', '5000');
    await page.click('#confirm-brief-btn');
    await page.click('#generate-plan-btn');
    await page.waitForSelector('#plan-workspace:not([hidden])');
    await page.waitForFunction(
      () => document.getElementById('ws-tab-overview')?.getAttribute('aria-selected') === 'true'
    );

    assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join('; ')}`);
    assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join('; ')}`);
    console.log(
      'E2E + Axe Accessibility + Responsive verification PASSED (13/13 scenarios, 0 violations).'
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
