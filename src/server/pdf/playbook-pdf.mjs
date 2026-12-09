import { cleanEventBrief } from '../../../shared/event-schema.mjs';
import { formatINRAscii } from '../../../shared/money.mjs';
import { normalizePlan } from '../../../shared/plan-schema.mjs';
import { validatePlan } from '../../../shared/validation.mjs';
import { redactSecrets } from '../security.mjs';

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 44;
const CONTENT_W = PAGE_W - MARGIN * 2; // 507pt

const COLORS = {
  forest: '#102b22',
  navy: '#131b26',
  slate: '#344050',
  muted: '#505d6d',
  accent: '#0f5c54',
  sage: '#a7c59b',
  amberPetal: '#e2b776',
  jade: '#6d9e86',
  accentSoft: '#e5f2ef',
  amber: '#884008',
  amberSoft: '#fdf1e3',
  danger: '#991b1b',
  dangerSoft: '#fcebeb',
  line: '#d5dad2',
  rowAlt: '#f7f6f2',
  white: '#ffffff',
};

const TRANSLITERATE_MAP = new Map([
  ['₹', 'INR '],
  ['–', '-'],
  ['—', '-'],
  ['−', '-'],
  ['‘', "'"],
  ['’', "'"],
  ['“', '"'],
  ['”', '"'],
  ['•', '*'],
  ['·', '|'],
  ['…', '...'],
  ['✓', '[OK]'],
  ['×', 'x'],
  ['→', '->'],
  ['≥', '>='],
  ['≤', '<='],
]);

function toPdfAscii(value) {
  let str = redactSecrets(String(value ?? ''));
  for (const [k, v] of TRANSLITERATE_MAP) {
    str = str.split(k).join(v);
  }
  return str
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/\s+/g, ' ')
    .trim();
}

function pdfEscape(str) {
  return toPdfAscii(str).replace(/([\\()])/g, '\\$1');
}

function rgb(hex) {
  const n = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3));
  return n.join(' ');
}

function wrapText(text, maxChars) {
  const clean = toPdfAscii(text);
  if (!clean) return [''];
  const words = clean.split(' ');
  const lines = [];
  let line = '';

  for (const word of words) {
    if (word.length > maxChars) {
      if (line) {
        lines.push(line);
        line = '';
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      continue;
    }
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function estimateMaxChars(colWidth, fontSize) {
  return Math.max(8, Math.floor((colWidth - 10) / (fontSize * 0.54)));
}

/**
 * Generates a standalone multi-page A4 Planorama Event Playbook PDF.
 * Never embeds API keys, private prompts, or raw provider payloads.
 */
export function generatePlaybookPdf({
  event: rawEvent,
  plan: rawPlan,
  aiFindings = [],
  mode = 'demo',
  edited = false,
  generatedAt = new Date().toISOString(),
}) {
  const event = cleanEventBrief(rawEvent);
  const plan = normalizePlan(rawPlan, { preserveRawArithmetic: true });
  const validation = validatePlan(plan, event, { edited, aiIssues: aiFindings });

  const pages = [];
  let ops = [];
  let y = 0;

  const rect = (x, top, w, h, hex) => {
    ops.push(
      `${rgb(hex)} rg ${x.toFixed(1)} ${(PAGE_H - top - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`
    );
  };
  const strokeRect = (x, top, w, h, hex, lw = 0.75) => {
    ops.push(
      `${lw} w ${rgb(hex)} RG ${x.toFixed(1)} ${(PAGE_H - top - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`
    );
  };
  const hline = (x, top, w, hex = COLORS.line, lw = 0.7) => {
    ops.push(
      `${lw} w ${rgb(hex)} RG ${x.toFixed(1)} ${(PAGE_H - top).toFixed(1)} m ${(x + w).toFixed(1)} ${(PAGE_H - top).toFixed(1)} l S`
    );
  };
  const textAt = (txt, x, top, size = 10, bold = false, hex = COLORS.navy) => {
    ops.push(
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(hex)} rg 1 0 0 1 ${x.toFixed(1)} ${(PAGE_H - top - size).toFixed(1)} Tm (${pdfEscape(txt)}) Tj ET`
    );
  };
  const drawThreePetalBrandTile = (x, top, size = 28) => {
    const bx = x;
    const by = PAGE_H - top - size;
    const r = size * 0.24;
    const k = 0.55228475;
    const rk = r * k;
    ops.push(`${rgb(COLORS.forest)} rg`);
    ops.push(
      [
        `${(bx + r).toFixed(2)} ${by.toFixed(2)} m`,
        `${(bx + size - r).toFixed(2)} ${by.toFixed(2)} l`,
        `${(bx + size - r + rk).toFixed(2)} ${by.toFixed(2)} ${(bx + size).toFixed(2)} ${(by + r - rk).toFixed(2)} ${(bx + size).toFixed(2)} ${(by + r).toFixed(2)} c`,
        `${(bx + size).toFixed(2)} ${(by + size - r).toFixed(2)} l`,
        `${(bx + size).toFixed(2)} ${(by + size - r + rk).toFixed(2)} ${(bx + size - r + rk).toFixed(2)} ${(by + size).toFixed(2)} ${(bx + size - r).toFixed(2)} ${(by + size).toFixed(2)} c`,
        `${(bx + r).toFixed(2)} ${(by + size).toFixed(2)} l`,
        `${(bx + r - rk).toFixed(2)} ${(by + size).toFixed(2)} ${bx.toFixed(2)} ${(by + size - r + rk).toFixed(2)} ${bx.toFixed(2)} ${(by + size - r).toFixed(2)} c`,
        `${bx.toFixed(2)} ${(by + r).toFixed(2)} l`,
        `${bx.toFixed(2)} ${(by + r - rk).toFixed(2)} ${(bx + r - rk).toFixed(2)} ${by.toFixed(2)} ${(bx + r).toFixed(2)} ${by.toFixed(2)} c h f`,
      ].join(' ')
    );

    const cx = bx + size / 2;
    const cy = by + size / 2;
    const scale = (size / 100) * 0.94;
    const petals = [
      [0, COLORS.sage],
      [-120, COLORS.amberPetal],
      [-240, COLORS.jade],
    ];
    for (const [deg, color] of petals) {
      const rad = (deg * Math.PI) / 180;
      const cos = (Math.cos(rad) * scale).toFixed(5);
      const sin = (Math.sin(rad) * scale).toFixed(5);
      const nsin = (-Math.sin(rad) * scale).toFixed(5);
      ops.push(
        `q ${cos} ${sin} ${nsin} ${cos} ${cx.toFixed(2)} ${cy.toFixed(2)} cm ${rgb(color)} rg -8 -3 m -37 10 -30 42 -10 40 c 12 38 20 12 7 -2 c 0 -10 l h f Q`
      );
    }

    const cr = 10.5 * scale;
    const ck = cr * k;
    ops.push(`${rgb(COLORS.forest)} rg`);
    ops.push(
      [
        `${(cx + cr).toFixed(2)} ${cy.toFixed(2)} m`,
        `${(cx + cr).toFixed(2)} ${(cy + ck).toFixed(2)} ${(cx + ck).toFixed(2)} ${(cy + cr).toFixed(2)} ${cx.toFixed(2)} ${(cy + cr).toFixed(2)} c`,
        `${(cx - ck).toFixed(2)} ${(cy + cr).toFixed(2)} ${(cx - cr).toFixed(2)} ${(cy + ck).toFixed(2)} ${(cx - cr).toFixed(2)} ${cy.toFixed(2)} c`,
        `${(cx - cr).toFixed(2)} ${(cy - ck).toFixed(2)} ${(cx - ck).toFixed(2)} ${(cy - cr).toFixed(2)} ${cx.toFixed(2)} ${(cy - cr).toFixed(2)} c`,
        `${(cx + ck).toFixed(2)} ${(cy - cr).toFixed(2)} ${(cx + cr).toFixed(2)} ${(cy - ck).toFixed(2)} ${(cx + cr).toFixed(2)} ${cy.toFixed(2)} c h f`,
      ].join(' ')
    );
  };

  const eventLabel = toPdfAscii(event.name || event.type || 'Event Playbook');

  function startPage(isFirst = false) {
    if (ops.length) pages.push(ops);
    ops = [];
    if (isFirst) {
      rect(0, 0, PAGE_W, 7, COLORS.forest);
      drawThreePetalBrandTile(MARGIN, 17, 26);
      textAt('planorama.', MARGIN + 34, 18, 13, true, COLORS.navy);
      textAt('EVENT PLAYBOOK', MARGIN + 34, 33, 8, true, COLORS.accent);
      textAt(
        'Big ideas. Brilliantly planned.',
        PAGE_W - MARGIN - 135,
        25,
        8.5,
        false,
        COLORS.muted
      );
      hline(MARGIN, 50, CONTENT_W, COLORS.line);
      y = 63;
    } else {
      rect(0, 0, PAGE_W, 5, COLORS.forest);
      drawThreePetalBrandTile(MARGIN, 13, 15);
      textAt(`planorama.  |  ${eventLabel.slice(0, 48)}`, MARGIN + 21, 16, 8.5, true, COLORS.slate);
      textAt(event.date || '', PAGE_W - MARGIN - 62, 16, 8.5, false, COLORS.muted);
      hline(MARGIN, 34, CONTENT_W, COLORS.line);
      y = 48;
    }
  }

  function ensureSpace(neededHeight, onNewPage) {
    if (y + neededHeight > PAGE_H - 54) {
      startPage(false);
      if (onNewPage) onNewPage();
    }
  }

  function drawSectionHeader(num, title) {
    ensureSpace(135);
    y += 10;
    textAt(num, MARGIN, y + 3, 10, true, COLORS.accent);
    textAt(title, MARGIN + 24, y, 15, true, COLORS.navy);
    y += 22;
    hline(MARGIN, y, CONTENT_W, COLORS.accent, 1.1);
    y += 10;
  }

  function drawParagraph(
    str,
    { x = MARGIN, width = CONTENT_W, size = 9.5, bold = false, color = COLORS.navy, gap = 4 } = {}
  ) {
    const maxChars = estimateMaxChars(width, size) + 4;
    const lines = wrapText(str, maxChars);
    for (const line of lines) {
      ensureSpace(size + 5);
      textAt(line, x, y, size, bold, color);
      y += size + 4;
    }
    y += gap;
  }

  function drawTable(columns, rows, emptyText) {
    if (!rows.length) {
      drawParagraph(emptyText, { color: COLORS.muted, size: 9.5 });
      return;
    }

    const drawHeader = () => {
      rect(MARGIN, y, CONTENT_W, 20, COLORS.navy);
      let cx = MARGIN;
      for (const col of columns) {
        textAt(col.label, cx + 6, y + 6, 8.5, true, COLORS.white);
        cx += col.width;
      }
      y += 20;
    };

    const firstRowMaxLines = Math.max(
      ...columns.map(
        (col, cIdx) => wrapText(rows[0][cIdx] ?? '', estimateMaxChars(col.width, 8.8)).length
      )
    );
    ensureSpace(24 + firstRowMaxLines * 12 + 12);
    drawHeader();

    rows.forEach((row, idx) => {
      const cellLines = columns.map((col, cIdx) => {
        const val = row[cIdx] ?? '';
        return wrapText(val, estimateMaxChars(col.width, 8.8));
      });
      const maxLines = Math.max(...cellLines.map((l) => l.length));
      const rowHeight = maxLines * 12 + 10;

      ensureSpace(rowHeight + 4, drawHeader);

      if (idx % 2 === 1) {
        rect(MARGIN, y, CONTENT_W, rowHeight, COLORS.rowAlt);
      }
      let cx = MARGIN;
      columns.forEach((col, cIdx) => {
        const lines = cellLines[cIdx];
        lines.forEach((line, lIdx) => {
          textAt(line, cx + 6, y + 5 + lIdx * 12, 8.8, Boolean(col.bold), col.color || COLORS.navy);
        });
        cx += col.width;
      });
      y += rowHeight;
      hline(MARGIN, y, CONTENT_W, COLORS.line, 0.5);
    });
    y += 10;
  }

  // --- PAGE 1: Cover / Executive Summary ---
  startPage(true);

  const titleLines = wrapText(eventLabel, 32);
  for (const tl of titleLines) {
    textAt(tl, MARGIN, y, 22, true, COLORS.navy);
    y += 26;
  }
  const metaParts = [
    event.type && event.name ? `Type: ${event.type}` : null,
    `Date: ${event.date || 'Unscheduled'}`,
    `Guests: ${event.guests || 0}`,
    event.location ? `Location: ${event.location}` : null,
    `Mode: ${mode === 'gemini' ? 'Gemini AI Multi-Agent' : 'Demo Simulation'}`,
  ].filter(Boolean);
  drawParagraph(metaParts.join('  |  '), { size: 9.5, color: COLORS.slate, gap: 6 });

  // Review status banner
  const blockingCount =
    validation.blockingCount + aiFindings.filter((f) => f.blocksApproval).length;
  let statusText =
    'Status: Validated (0 blocking issues; confirm real-world vendor quotes and safety)';
  let statusBg = COLORS.accentSoft;
  let statusFg = COLORS.accent;
  if (blockingCount > 0) {
    statusText = `Status: Action Required (${blockingCount} blocking issue(s) remain unresolved)`;
    statusBg = COLORS.dangerSoft;
    statusFg = COLORS.danger;
  } else if (edited) {
    statusText = 'Status: Manually edited (deterministic checks current; AI re-review recommended)';
    statusBg = COLORS.amberSoft;
    statusFg = COLORS.amber;
  }
  rect(MARGIN, y, CONTENT_W, 24, statusBg);
  strokeRect(MARGIN, y, CONTENT_W, 24, statusFg, 0.6);
  textAt(statusText, MARGIN + 10, y + 7, 9, true, statusFg);
  y += 32;

  // KPI cards (3 columns)
  const avail = formatINRAscii(event.budget || 0);
  const alloc = formatINRAscii(validation.budgetSummary.allocatedPaise / 100);
  const remNum = validation.budgetSummary.remainingPaise / 100;
  const rem = (remNum < 0 ? '-' : '') + formatINRAscii(Math.abs(remNum));
  const perGuest = formatINRAscii(validation.budgetSummary.perGuestPaise / 100);
  const doneCount = plan.checklist.filter((c) => c.done).length;

  const cardW = (CONTENT_W - 16) / 3;
  const cards = [
    ['BUDGET CEILING', avail, `Per guest est: ${perGuest}`],
    ['ALLOCATED TOTAL', alloc, `Contingency: ${validation.budgetSummary.contingencyPercent}%`],
    ['REMAINING / TASKS', rem, `Checklist: ${doneCount}/${plan.checklist.length} done`],
  ];
  cards.forEach(([label, big, sub], idx) => {
    const x = MARGIN + idx * (cardW + 8);
    rect(x, y, cardW, 58, COLORS.rowAlt);
    strokeRect(x, y, cardW, 58, COLORS.line, 0.6);
    textAt(label, x + 10, y + 8, 7.5, true, COLORS.muted);
    textAt(big, x + 10, y + 21, 13, true, idx === 2 && remNum < 0 ? COLORS.danger : COLORS.accent);
    textAt(sub, x + 10, y + 41, 8, false, COLORS.slate);
  });
  y += 70;

  // Executive Summary & Brief details
  if (plan.executiveSummary) {
    drawParagraph(plan.executiveSummary, { size: 9.5, color: COLORS.navy, gap: 4 });
  }
  const optionalNotes = [
    event.audienceType ? `Audience: ${event.audienceType}` : null,
    event.venuePreference ? `Venue preference: ${event.venuePreference}` : null,
    event.dietaryNeeds ? `Dietary: ${event.dietaryNeeds}` : null,
    event.accessibilityNeeds ? `Accessibility: ${event.accessibilityNeeds}` : null,
    event.equipmentNeeds ? `Equipment: ${event.equipmentNeeds}` : null,
    event.notes ? `Notes: ${event.notes}` : null,
  ].filter(Boolean);
  if (optionalNotes.length) {
    drawParagraph(optionalNotes.join('  |  '), { size: 8.8, color: COLORS.slate, gap: 4 });
  }
  drawParagraph(
    `Generated on: ${generatedAt.slice(0, 19).replace('T', ' ')} UTC  |  Readiness: ${validation.readiness.status} (${validation.readiness.score}/${validation.readiness.maxScore} checks)`,
    {
      size: 8.5,
      color: COLORS.muted,
      gap: 6,
    }
  );

  // --- Section 01: Budget ---
  drawSectionHeader('01', 'Budget Overview & Itemized Breakdown');
  const budgetCols = [
    { label: 'Category & Line Item', width: 237 },
    { label: 'Qty', width: 45 },
    { label: 'Unit Cost', width: 85 },
    { label: 'Total', width: 85, bold: true },
    { label: 'Status', width: 55 },
  ];
  const budgetRows = plan.budget.map((b) => [
    `${b.category}: ${b.name}${b.notes ? ' (' + b.notes + ')' : ''}`,
    String(b.quantity ?? 1),
    formatINRAscii(b.unitCost ?? b.amount ?? 0),
    formatINRAscii(b.amount ?? 0),
    b.status === 'confirmed' ? 'Confirmed' : 'Estimated',
  ]);
  drawTable(budgetCols, budgetRows, 'No budget entries recorded.');

  // --- Section 02: Schedule ---
  drawSectionHeader('02', 'Run of Show (Schedule)');
  const schedCols = [
    { label: 'Time', width: 80, bold: true },
    { label: 'Activity & Notes', width: 257 },
    { label: 'Owner', width: 90 },
    { label: 'Location', width: 80 },
  ];
  const schedRows = plan.schedule.map((s) => [
    `${s.start} - ${s.end}`,
    `${s.title}${s.description ? ' - ' + s.description : ''}`,
    s.owner || 'Organizer',
    s.location || 'Main Venue',
  ]);
  drawTable(schedCols, schedRows, 'No schedule items recorded.');

  // --- Section 03: Action Checklist ---
  drawSectionHeader('03', 'Preparation & Execution Checklist');
  const phaseMap = { before: 'Before', event_day: 'Event Day', after: 'After' };
  const taskCols = [
    { label: 'Action Item', width: 267 },
    { label: 'Phase & Priority', width: 85 },
    { label: 'Owner', width: 85 },
    { label: 'Deadline', width: 70 },
  ];
  const taskRows = plan.checklist.map((t) => [
    `${t.done ? '[x] ' : '[ ] '}${t.task}`,
    `${phaseMap[t.phase] || 'Before'} (${t.priority || 'medium'})`,
    t.owner || 'Organizer',
    t.deadline || event.date || '-',
  ]);
  drawTable(taskCols, taskRows, 'No checklist items recorded.');

  // --- Section 04: Risk Register, Contingency & Assumptions ---
  drawSectionHeader('04', 'Risk Register, Contingency & Assumptions');
  const riskCols = [
    { label: 'Severity / Area', width: 95, bold: true },
    { label: 'Risk & Recommended Mitigation', width: 342 },
    { label: 'Status', width: 70 },
  ];
  const riskRows = plan.risks.map((r) => [
    `${(r.severity || 'medium').toUpperCase()} / ${r.category || 'Ops'}`,
    `${r.description} | Mitigation: ${r.mitigation}`,
    r.addressed ? 'Addressed' : 'Open',
  ]);
  drawTable(riskCols, riskRows, 'No risks recorded.');

  if (validation.findings.length || aiFindings.length) {
    drawParagraph('Validation & Audit Findings:', {
      size: 9.5,
      bold: true,
      color: COLORS.navy,
      gap: 2,
    });
    for (const f of validation.findings) {
      drawParagraph(
        `* [${f.severity.toUpperCase()} - ${f.section}] ${f.message}${f.recommendation ? ' -> ' + f.recommendation : ''}`,
        {
          size: 8.8,
          color: f.blocksApproval ? COLORS.danger : COLORS.slate,
          gap: 2,
        }
      );
    }
    for (const f of aiFindings) {
      drawParagraph(
        `* [AI ${f.severity.toUpperCase()} - ${f.section}] ${f.explanation}${f.recommendedCorrection ? ' -> ' + f.recommendedCorrection : ''}`,
        {
          size: 8.8,
          color: f.blocksApproval ? COLORS.danger : COLORS.slate,
          gap: 2,
        }
      );
    }
  }

  if (plan.contingencyRecommendation) {
    drawParagraph(`Contingency Guidance: ${plan.contingencyRecommendation}`, {
      size: 9,
      bold: true,
      color: COLORS.accent,
      gap: 4,
    });
  }

  if (plan.assumptions?.length) {
    drawParagraph('Assumptions Requiring Human Confirmation:', {
      size: 9.5,
      bold: true,
      color: COLORS.navy,
      gap: 2,
    });
    for (const assumption of plan.assumptions) {
      drawParagraph(`* ${assumption}`, { size: 8.8, color: COLORS.slate, gap: 2 });
    }
  }

  drawParagraph(
    'Disclaimer: All costs, schedules, and staffing allocations in this playbook are planning estimates only. Confirm written vendor quotes, venue capacity, permits, emergency exits, and accessibility accommodations prior to committing funds.',
    { size: 8.2, color: COLORS.muted, gap: 2 }
  );

  pages.push(ops);

  // Build PDF binary objects (Catalog, Pages, Fonts, Content Streams, Page objects)
  const objs = [
    null,
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];

  const pageIds = [];
  pages.forEach((pageOps, idx) => {
    ops = pageOps;
    hline(MARGIN, PAGE_H - 36, CONTENT_W, COLORS.line, 0.6);
    textAt(
      'Planorama Event Playbook  |  Verify vendor quotes & safety on site',
      MARGIN,
      PAGE_H - 28,
      8,
      false,
      COLORS.muted
    );
    textAt(
      `Page ${idx + 1} of ${pages.length}`,
      PAGE_W - MARGIN - 54,
      PAGE_H - 28,
      8,
      true,
      COLORS.slate
    );

    const streamText = pageOps.join('\n');
    const streamId = objs.length;
    objs.push(
      `<< /Length ${Buffer.byteLength(streamText, 'utf8')} >>\nstream\n${streamText}\nendstream`
    );
    const pageId = objs.length;
    pageIds.push(pageId);
    objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`
    );
  });

  objs[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 1; i < objs.length; i++) {
    offsets.push(Buffer.byteLength(out, 'utf8'));
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(out, 'utf8');
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(out, 'utf8');
}
