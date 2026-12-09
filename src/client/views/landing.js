import { wireTablist } from '../a11y.js';
import { el, statusChip } from '../dom.js';

const SHOWCASE_DATA = {
  collab: {
    title: 'Multi-Agent Critique & Revision Loop',
    desc: "Mastermind sets category ceilings and schedule windows. Workhorse builds the draft. Devil's Advocate and deterministic checks catch flaws and force concrete revisions before approval.",
    render() {
      const list = el('div', { className: 'trace-list' });
      const items = [
        [
          'Mastermind',
          'Round 0',
          'Decomposed 150-guest Hackathon (₹80,000) into 6 budget targets and 4 acceptance rules.',
          'Completed',
          'info',
        ],
        [
          'Workhorse',
          'Round 1',
          'Generated initial budget, schedule, and tasks (with venue cost overrun & overlap).',
          'Drafted',
          'warn',
        ],
        [
          "Devil's Advocate",
          'Round 1',
          'Rejected: Venue exceeded ceiling by ₹9,600; 09:00–09:30 overlapped setup; missing safety walkthrough.',
          'Revision Requested',
          'danger',
        ],
        [
          'Workhorse',
          'Round 2',
          'Balanced budget to ₹80,000, cleared schedule overlap, and added event-day safety verification.',
          'Verified',
          'ok',
        ],
      ];
      for (const [agent, round, summary, status, tone] of items) {
        list.append(
          el(
            'div',
            { className: 'trace-card' },
            el(
              'div',
              { className: 'trace-head' },
              el('strong', { text: `${agent} · ${round}` }),
              statusChip(status, tone)
            ),
            el('p', { className: 'trace-meta', text: summary })
          )
        );
      }
      return list;
    },
  },
  budget: {
    title: 'Integer-Exact Budget & Accessible Breakdown',
    desc: 'Tracks quantity × unit cost in minor units, distinguishes estimated vs confirmed supplier quotes, and provides an accessible table for every chart.',
    render() {
      const rows = [
        [
          'Venue & Facilities',
          'Campus auditorium & breakout rooms',
          '1',
          '₹16,000',
          '₹16,000',
          'Estimated',
        ],
        [
          'Food & Beverages',
          'Meals, tea & hydration per participant',
          '150',
          '₹186',
          '₹27,900',
          'Estimated',
        ],
        [
          'Equipment & AV',
          'Wi-Fi, power strips, projector & mics',
          '1',
          '₹16,000',
          '₹16,000',
          'Estimated',
        ],
        [
          'Staffing & Operations',
          'Badges, signage & volunteer ops',
          '1',
          '₹8,000',
          '₹8,000',
          'Estimated',
        ],
        [
          'Safety & Permits',
          'First-aid kit & safety signage',
          '1',
          '₹4,000',
          '₹4,000',
          'Estimated',
        ],
        ['Contingency', 'Reserve buffer (10.1%)', '1', '₹8,100', '₹8,100', 'Estimated'],
      ];
      const table = el(
        'table',
        { className: 'data-table' },
        el('caption', {
          className: 'visually-hidden',
          text: 'Sample hackathon budget breakdown totaling ₹80,000',
        }),
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            ...['Category', 'Line Item', 'Qty', 'Unit Cost', 'Total', 'Status'].map((h) =>
              el('th', { scope: 'col', text: h })
            )
          )
        ),
        el(
          'tbody',
          {},
          rows.map((r) =>
            el(
              'tr',
              {},
              r.map((c) => el('td', { text: c }))
            )
          )
        )
      );
      return el(
        'div',
        {
          className: 'table-wrapper',
          tabindex: '0',
          role: 'region',
          'aria-label': 'Sample budget table',
        },
        table
      );
    },
  },
  timeline: {
    title: 'Chronological Run-of-Show with Conflict Detection',
    desc: 'Includes setup, registration, core activities, breaks, and teardown with explicit owners and locations.',
    render() {
      const rows = [
        [
          '08:30 – 09:30',
          'Setup, Wi-Fi load check & safety walkthrough',
          'Operations Lead',
          'All Areas',
        ],
        ['09:30 – 10:30', 'Participant check-in & kit distribution', 'Registration Desk', 'Lobby'],
        ['10:30 – 13:30', 'Opening kickoff & build sprint', 'Event & Mentor Leads', 'Main Hall'],
        ['13:30 – 14:30', 'Staggered lunch & networking break', 'Catering Lead', 'Dining Area'],
        ['14:30 – 17:30', 'Demo expo, awards & closing', 'Jury Panel', 'Main Hall'],
        [
          '17:30 – 18:15',
          'Teardown, waste clearance & venue handover',
          'Operations Lead',
          'All Areas',
        ],
      ];
      const table = el(
        'table',
        { className: 'data-table' },
        el('caption', { className: 'visually-hidden', text: 'Sample event timeline' }),
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            ...['Time', 'Activity', 'Owner', 'Location'].map((h) =>
              el('th', { scope: 'col', text: h })
            )
          )
        ),
        el(
          'tbody',
          {},
          rows.map((r) =>
            el(
              'tr',
              {},
              r.map((c) => el('td', { text: c }))
            )
          )
        )
      );
      return el(
        'div',
        {
          className: 'table-wrapper',
          tabindex: '0',
          role: 'region',
          'aria-label': 'Sample timeline table',
        },
        table
      );
    },
  },
  checklist: {
    title: 'Phased Action Checklist & Dependencies',
    desc: 'Organized into Before Event, Event Day, and After Event with priorities, owners, deadlines, and dependency tracking.',
    render() {
      const list = el('ul', { className: 'list-tight' });
      const items = [
        '[Before · High] Confirm hall capacity for 150 attendees and step-free access (Venue Lead)',
        '[Before · High] Collect written catering & AV quotes within category ceiling (Finance Lead)',
        '[Event Day · High] Complete fire exit, first-aid, and wheelchair path check before doors open (Safety Lead)',
        '[After · Medium] Reconcile vendor invoices against budget ceiling and archive receipts (Finance Lead)',
      ];
      for (const item of items) list.append(el('li', { text: item }));
      return list;
    },
  },
  risks: {
    title: 'Risk Register & Deterministic Readiness',
    desc: 'Separates unconfirmed real-world assumptions from objective validation errors. Readiness is computed deterministically from 6 documented criteria.',
    render() {
      return el(
        'div',
        { className: 'card-grid-2' },
        el(
          'div',
          { className: 'trace-card' },
          el('strong', { text: 'Deterministic Checks (Authoritative)' }),
          el('p', {
            className: 'trace-meta',
            text: 'Budget ceiling, line-item math, contingency >= 5%, schedule overlaps, and acyclic task dependencies.',
          })
        ),
        el(
          'div',
          { className: 'trace-card' },
          el('strong', { text: 'Human Confirmation Assumptions' }),
          el('p', {
            className: 'trace-meta',
            text: 'Supplier quotes, venue permits, power capacity, and dietary/accessibility counts are explicitly marked as unverified estimates.',
          })
        )
      );
    },
  },
  pdf: {
    title: 'Standalone A4 Planorama Event Playbook',
    desc: 'Server-generated multi-page PDF with executive summary, KPI cards, itemized budget table, run-of-show, phased checklist, risk register, repeated headers, and actual review status.',
    render() {
      return el('p', {
        className: 'field-hint',
        text: 'Select "Download Playbook PDF" in the workspace after generating any plan to inspect the real multi-page A4 document (a pre-generated sample is also available in docs/sample-playbook.pdf).',
      });
    },
  },
};

export function initLandingShowcase() {
  // 1. Hero & Revision Loop gentle step cycler (respects prefers-reduced-motion & has Pause button)
  const toggleBtn = document.getElementById('hero-loop-toggle');
  const heroSteps = Array.from(document.querySelectorAll('#hero-loop-steps [data-preview-step]'));
  const flowNodes = Array.from(document.querySelectorAll('#revision-flow [data-flow]'));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let activeStep = 0;
  let paused = reducedMotion;
  let timer = null;

  const paintStep = (idx) => {
    heroSteps.forEach((n, i) => n.classList.toggle('is-active', i === idx));
    flowNodes.forEach((n, i) => n.classList.toggle('is-current', i === idx % flowNodes.length));
  };

  const updateToggleLabel = () => {
    if (toggleBtn) {
      toggleBtn.textContent = paused ? 'Play cycle' : 'Pause cycle';
    }
  };

  const startLoop = () => {
    clearInterval(timer);
    if (paused) return;
    timer = setInterval(() => {
      activeStep = (activeStep + 1) % Math.max(1, heroSteps.length);
      paintStep(activeStep);
    }, 2400);
  };

  if (toggleBtn) {
    updateToggleLabel();
    toggleBtn.addEventListener('click', () => {
      paused = !paused;
      updateToggleLabel();
      if (paused) clearInterval(timer);
      else startLoop();
    });
  }
  paintStep(0);
  startLoop();

  // 2. Interactive Showcase Tabs
  const tablist = document.getElementById('showcase-tablist');
  const panel = document.getElementById('showcase-panel');
  if (!tablist || !panel) return;

  const selectTab = (tabKey) => {
    const spec = SHOWCASE_DATA[tabKey] || SHOWCASE_DATA.collab;
    for (const btn of tablist.querySelectorAll('[role="tab"]')) {
      const selected = btn.dataset.tab === tabKey;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      btn.tabIndex = selected ? 0 : -1;
      if (selected) panel.setAttribute('aria-labelledby', btn.id);
    }
    panel.replaceChildren(
      el('h3', { className: 'mb-1', text: spec.title }),
      el('p', { className: 'field-hint mb-2', text: spec.desc }),
      spec.render()
    );
  };

  wireTablist(tablist, selectTab);
  selectTab('collab');
}
