import { cleanEventBrief, getLocalTodayISO } from './event-schema.mjs';
import { formatINR } from './money.mjs';
import { normalizePlan } from './plan-schema.mjs';
import { validatePlan } from './validation.mjs';

function subtractDaysISO(dateISO, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return getLocalTodayISO();
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - days));
  return dt.toISOString().slice(0, 10);
}

function addDaysISO(dateISO, days) {
  return subtractDaysISO(dateISO, -days);
}

function classifyEventProfile(event) {
  const low = `${event.type} ${event.notes || ''} ${event.audienceType || ''}`.toLowerCase();
  if (/hack|code|tech fest|coding|ideathon/.test(low)) return 'hackathon';
  if (/wedding|reception|engagement|sangeet/.test(low)) return 'wedding';
  if (/conference|seminar|symposium|summit|keynote/.test(low)) return 'conference';
  if (/workshop|bootcamp|training/.test(low)) return 'workshop';
  if (/birthday|anniversary|party|farewell|graduation/.test(low)) return 'celebration';
  return 'general';
}

function getProfileActivities(profile, event) {
  const label = event.name || event.type;
  switch (profile) {
    case 'hackathon':
      return [
        {
          title: 'Participant check-in & Wi-Fi onboarding',
          start: '09:30',
          end: '10:30',
          kind: 'session',
          owner: 'Registration Desk',
          description:
            'Verify team badges, distribute lanyards, and test power strips and Wi-Fi credentials.',
        },
        {
          title: 'Opening kickoff & problem tracks briefing',
          start: '10:30',
          end: '11:15',
          kind: 'session',
          owner: 'Event Lead',
          description: `Welcome ${event.guests} participants, explain judging rubric, safety rules, and submission deadline.`,
        },
        {
          title: 'Build sprint & mentor office hours',
          start: '11:15',
          end: '13:30',
          kind: 'session',
          owner: 'Mentor Team',
          description: 'Teams ideate and build prototypes while technical mentors circulate.',
        },
        {
          title: 'Lunch & energy break',
          start: '13:30',
          end: '14:30',
          kind: 'break',
          owner: 'Catering Lead',
          description: 'Serve staggered meal service with clear allergen & dietary labels.',
        },
        {
          title: 'Prototype freeze & demo expo',
          start: '14:30',
          end: '16:45',
          kind: 'session',
          owner: 'Jury Panel',
          description: 'Live project pitches and hands-on table judging across tracks.',
        },
        {
          title: 'Awards, feedback & closing ceremony',
          start: '16:45',
          end: '17:30',
          kind: 'session',
          owner: 'Event Lead',
          description:
            'Announce track winners, thank volunteers, and collect participant feedback.',
        },
      ];
    case 'wedding':
      return [
        {
          title: 'Guest welcome & hospitality lounge',
          start: '17:00',
          end: '18:00',
          kind: 'session',
          owner: 'Hospitality Lead',
          description: 'Welcome drinks, seating assistance, and accessible escort support.',
        },
        {
          title: 'Ceremonial entry & blessings',
          start: '18:00',
          end: '19:15',
          kind: 'session',
          owner: 'MC & Family Coordinator',
          description: 'Main ceremony proceedings with coordinated AV and photography.',
        },
        {
          title: 'Live performances & photo portraits',
          start: '19:15',
          end: '20:15',
          kind: 'transition',
          owner: 'Stage Coordinator',
          description: 'Family portraits, cultural set, and stage turnover before dinner.',
        },
        {
          title: 'Celebration dinner service',
          start: '20:15',
          end: '21:45',
          kind: 'break',
          owner: 'Catering Manager',
          description:
            'Multi-counter dinner service with clearly marked vegetarian/allergen stations.',
        },
      ];
    case 'conference':
      return [
        {
          title: 'Badge pickup & morning coffee',
          start: '09:00',
          end: '09:45',
          kind: 'session',
          owner: 'Guest Ops',
          description: 'Check-in desks, speaker mic test, and accessibility seating check.',
        },
        {
          title: 'Opening keynote & Q&A',
          start: '09:45',
          end: '11:00',
          kind: 'session',
          owner: 'Program Chair',
          description: `Main stage keynote tailored to ${event.audienceType || 'attendees'}.`,
        },
        {
          title: 'Networking break',
          start: '11:00',
          end: '11:30',
          kind: 'break',
          owner: 'Hospitality',
          description: 'Refreshments and moderated peer introductions.',
        },
        {
          title: 'Panel track & interactive workshop',
          start: '11:30',
          end: '13:15',
          kind: 'session',
          owner: 'Track Leads',
          description: 'Moderated panel followed by interactive roundtable breakout.',
        },
        {
          title: 'Working lunch & partner booths',
          start: '13:15',
          end: '14:30',
          kind: 'break',
          owner: 'Catering Lead',
          description: 'Seated or buffet lunch with dedicated quiet dining space.',
        },
        {
          title: 'Closing synthesis & next steps',
          start: '14:30',
          end: '15:30',
          kind: 'session',
          owner: 'Program Chair',
          description: 'Key takeaways, feedback survey QR, and safe departure guidance.',
        },
      ];
    case 'workshop':
      return [
        {
          title: 'Participant check-in & kit distribution',
          start: '09:30',
          end: '10:00',
          kind: 'session',
          owner: 'Coordinator',
          description: 'Hand out printed guides, test seating layout, and verify accessibility.',
        },
        {
          title: 'Module 1: Foundations & live demo',
          start: '10:00',
          end: '11:30',
          kind: 'session',
          owner: 'Facilitator',
          description: `Interactive foundational session for ${label}.`,
        },
        {
          title: 'Tea & coffee stretch break',
          start: '11:30',
          end: '11:50',
          kind: 'break',
          owner: 'Hospitality',
          description: 'Light refreshments and Q&A warm-up.',
        },
        {
          title: 'Module 2: Hands-on group exercise',
          start: '11:50',
          end: '13:30',
          kind: 'session',
          owner: 'Facilitator',
          description: 'Guided small-group practice with roaming mentors.',
        },
        {
          title: 'Lunch & peer showcase',
          start: '13:30',
          end: '14:30',
          kind: 'break',
          owner: 'Catering Lead',
          description: 'Lunch service and informal table sharing.',
        },
        {
          title: 'Group debrief & takeaways',
          start: '14:30',
          end: '15:30',
          kind: 'session',
          owner: 'Facilitator',
          description: 'Share group outputs, action commitments, and feedback form.',
        },
      ];
    default:
      return [
        {
          title: 'Guest arrival & welcome refreshments',
          start: '10:00',
          end: '10:45',
          kind: 'session',
          owner: 'Host Team',
          description: `Greet ${event.guests} guests and handle accessible seating.`,
        },
        {
          title: `${label} main program`,
          start: '10:45',
          end: '12:30',
          kind: 'session',
          owner: 'Program Lead',
          description: 'Core hosted activities, interactive segments, and group highlights.',
        },
        {
          title: 'Meal & social mingling',
          start: '12:30',
          end: '13:45',
          kind: 'break',
          owner: 'Catering Lead',
          description: 'Food service with labeled dietary options and hydration station.',
        },
        {
          title: 'Closing toast & departure coordination',
          start: '13:45',
          end: '14:30',
          kind: 'session',
          owner: 'Host Team',
          description: 'Thank-you remarks, group photos, and transport check.',
        },
      ];
  }
}

export function buildDemoMastermindBlueprint(rawEvent) {
  const event = cleanEventBrief(rawEvent);
  const profile = classifyEventProfile(event);
  const budget = Number(event.budget);

  const weights =
    profile === 'hackathon'
      ? [
          ['Venue & Facilities', 20],
          ['Food & Beverages', 35],
          ['Equipment & AV', 20],
          ['Staffing & Operations', 10],
          ['Safety & Permits', 5],
          ['Contingency', 10],
        ]
      : [
          ['Venue & Facilities', 28],
          ['Food & Beverages', 34],
          ['Equipment & AV', 14],
          ['Staffing & Operations', 9],
          ['Safety & Permits', 5],
          ['Contingency', 10],
        ];

  return {
    summary: `[Simulated] Structured ${profile} blueprint for ${event.guests} guests within ${formatINR(budget)} on ${event.date}.`,
    planningSteps: [
      {
        id: 'ms-1',
        step: 'Allocate budget across core categories with 10% contingency',
        ownerRole: 'Workhorse',
        dependencyIds: [],
        deliverable: 'Itemized INR budget within ceiling',
      },
      {
        id: 'ms-2',
        step: 'Sequence chronological run-of-show with setup and cleanup buffers',
        ownerRole: 'Workhorse',
        dependencyIds: ['ms-1'],
        deliverable: 'Conflict-free schedule',
      },
      {
        id: 'ms-3',
        step: 'Create before/day-of/after checklist with safety and accessibility tasks',
        ownerRole: 'Workhorse',
        dependencyIds: ['ms-1', 'ms-2'],
        deliverable: 'Phased action checklist',
      },
      {
        id: 'ms-4',
        step: 'Audit arithmetic, overlaps, capacity, and missing safeguards',
        ownerRole: "Devil's Advocate",
        dependencyIds: ['ms-3'],
        deliverable: 'Approval or corrective findings',
      },
    ],
    budgetStrategy: weights.map(([category, targetPercent]) => ({
      category,
      targetPercent,
      maxInr: Math.floor((budget * targetPercent) / 100),
      rationale: `Target ${targetPercent}% allocation for ${event.type}.`,
    })),
    scheduleWindow: {
      startTime: profile === 'wedding' ? '16:00' : '08:30',
      endTime: profile === 'wedding' ? '22:30' : '18:15',
      setupMinutes: 60,
      cleanupMinutes: 45,
      transitionMinutes: 15,
    },
    priorities: event.priorities.length
      ? event.priorities
      : [
          'Stay within budget ceiling',
          'Zero schedule overlaps',
          'Safety and accessibility readiness',
        ],
    constraints: [
      `Total budget ceiling: ${formatINR(budget)}`,
      `Target headcount: ${event.guests}`,
      `Event date: ${event.date}`,
    ],
    acceptanceCriteria: [
      'Total allocated budget <= total budget ceiling with >= 5% contingency reserve.',
      'All budget line totals equal quantity × unit cost.',
      'Zero overlapping or inverted time ranges in run-of-show.',
      'Checklist covers before, event_day, and after phases including safety/accessibility.',
    ],
  };
}

export function buildDemoWorkhorsePlan(rawEvent, options = {}) {
  const event = cleanEventBrief(rawEvent);
  const profile = classifyEventProfile(event);
  const introduceDefect = Boolean(options.introduceDefect);
  const budget = Number(event.budget);
  const guests = Number(event.guests);

  // Split budget cleanly into exact integer INR line items so qty * unitCost === amount
  // and Round 2 allocations never exceed budget even for tiny budgets or huge guest counts.
  const venueAlloc = Math.floor(budget * (profile === 'hackathon' ? 0.2 : 0.28));
  const avAlloc = Math.floor(budget * (profile === 'hackathon' ? 0.2 : 0.14));
  const opsAlloc = Math.floor(budget * 0.1);
  const safetyAlloc = Math.floor(budget * 0.05);
  const baseContingency = Math.max(10, Math.floor(budget * 0.1));
  const foodPool = Math.max(
    0,
    budget - (venueAlloc + avAlloc + opsAlloc + safetyAlloc + baseContingency)
  );

  const perGuestPossible = foodPool >= guests;
  const foodQty = perGuestPossible ? guests : 1;
  const foodUnitCost = perGuestPossible ? Math.floor(foodPool / guests) : foodPool;
  const foodAlloc = foodQty * foodUnitCost;
  const finalContingency = Math.max(
    1,
    budget - (venueAlloc + avAlloc + opsAlloc + safetyAlloc + foodAlloc)
  );

  // Deliberately introduce an intentional budget overrun in Round 1 so judges can watch
  // deterministic validation + Devil's Advocate catch it and force a revision!
  const venueCostRound = introduceDefect
    ? venueAlloc + Math.max(500, Math.ceil(budget * 0.12))
    : venueAlloc;

  const budgetItems = [
    {
      id: 'b-1',
      category: 'Venue & Facilities',
      name: `${event.venuePreference ? event.venuePreference + ' ' : ''}Venue booking & seating (${event.location || 'local hall'})`,
      quantity: 1,
      unitCost: venueCostRound,
      amount: venueCostRound,
      status: 'estimated',
      notes: 'Estimated hall/campus block; confirm capacity and accessibility ramp.',
    },
    {
      id: 'b-2',
      category: 'Food & Beverages',
      name: perGuestPossible
        ? profile === 'hackathon'
          ? 'Meals, coffee & hydration per participant'
          : 'Catering & refreshments per guest'
        : 'Shared group water & light refreshment pool (tight budget)',
      quantity: foodQty,
      unitCost: foodUnitCost,
      amount: foodAlloc,
      status: 'estimated',
      notes: event.dietaryNeeds
        ? `Includes ${event.dietaryNeeds}.`
        : 'Confirm final headcount 72h prior.',
    },
    {
      id: 'b-3',
      category: 'Equipment & AV',
      name:
        profile === 'hackathon'
          ? 'High-speed Wi-Fi, power strips, projector & mics'
          : 'Sound system, projection & lighting setup',
      quantity: 1,
      unitCost: avAlloc,
      amount: avAlloc,
      status: 'estimated',
      notes: event.equipmentNeeds || 'Includes backup mic and extension cabling.',
    },
    {
      id: 'b-4',
      category: 'Staffing & Operations',
      name: 'Volunteer coordination, badges & signage',
      quantity: 1,
      unitCost: opsAlloc,
      amount: opsAlloc,
      status: 'estimated',
      notes: 'Signage, desk supplies, and volunteer stipends/meals.',
    },
    {
      id: 'b-5',
      category: 'Safety & Permits',
      name: 'First-aid kit, fire safety & accessibility signage',
      quantity: 1,
      unitCost: safetyAlloc,
      amount: safetyAlloc,
      status: 'estimated',
      notes: 'Emergency contacts posted at registration and stage.',
    },
    {
      id: 'b-6',
      category: 'Contingency',
      name: 'Unallocated contingency reserve (10%+ buffer)',
      quantity: 1,
      unitCost: finalContingency,
      amount: finalContingency,
      status: 'estimated',
      notes: 'Reserved for emergency vendor surcharges or last-minute headcount shifts.',
    },
  ];

  const coreActivities = getProfileActivities(profile, event);
  const setupStart = profile === 'wedding' ? '16:00' : '08:30';
  const setupEnd = coreActivities[0].start;
  const lastActivityEnd = coreActivities[coreActivities.length - 1].end;
  const [lh, lm] = lastActivityEnd.split(':').map(Number);
  const cleanupEndMin = Math.min(23 * 60 + 55, lh * 60 + lm + 45);
  const cleanupEnd = `${String(Math.floor(cleanupEndMin / 60)).padStart(2, '0')}:${String(cleanupEndMin % 60).padStart(2, '0')}`;

  // Deliberately introduce an overlapping schedule slot in Round 1
  const firstActivity = introduceDefect
    ? { ...coreActivities[0], start: setupStart === '16:00' ? '16:30' : '09:00' }
    : coreActivities[0];

  const schedule = [
    {
      id: 's-1',
      start: setupStart,
      end: setupEnd,
      title: 'Venue setup, AV test & safety walkthrough',
      description: 'Inspect exits, wheelchair paths, electrical load, and registration desks.',
      owner: 'Operations Lead',
      location: 'All Areas',
      kind: 'setup',
    },
    ...coreActivities.map((act, idx) => ({
      id: `s-${idx + 2}`,
      ...(idx === 0 ? firstActivity : act),
      location: idx === 0 ? 'Entrance Lobby' : 'Main Hall',
    })),
    {
      id: `s-${coreActivities.length + 2}`,
      start: lastActivityEnd,
      end: cleanupEnd,
      title: 'Teardown, waste clearance & venue handover',
      description: 'Return rented AV gear, sort waste/recycling, and sign venue checkout.',
      owner: 'Operations Lead',
      location: 'All Areas',
      kind: 'cleanup',
    },
  ];

  const checklist = [
    {
      id: 'c-1',
      phase: 'before',
      task: `Confirm venue capacity for ${guests} guests and step-free accessibility`,
      owner: 'Venue Lead',
      priority: 'high',
      deadline: subtractDaysISO(event.date, 14),
      dependencyIds: [],
      done: false,
    },
    {
      id: 'c-2',
      phase: 'before',
      task: 'Obtain written catering and AV quotes within category limits',
      owner: 'Finance Lead',
      priority: 'high',
      deadline: subtractDaysISO(event.date, 10),
      dependencyIds: ['c-1'],
      done: false,
    },
    {
      id: 'c-3',
      phase: 'before',
      task: `Collect dietary${event.dietaryNeeds ? ` (${event.dietaryNeeds})` : ''} and accessibility needs from attendees`,
      owner: 'Guest Experience',
      priority: 'medium',
      deadline: subtractDaysISO(event.date, 5),
      dependencyIds: ['c-2'],
      done: false,
    },
    ...(introduceDefect
      ? []
      : [
          {
            id: 'c-4',
            phase: 'event_day',
            task: 'Complete safety, first-aid, fire exit, and accessibility path walkthrough before doors open',
            owner: 'Safety Lead',
            priority: 'high',
            deadline: event.date,
            dependencyIds: ['c-1'],
            done: false,
          },
        ]),
    {
      id: 'c-5',
      phase: 'event_day',
      task: 'Run live AV, power distribution, and registration desk stress check 45 min pre-start',
      owner: 'Technical Lead',
      priority: 'high',
      deadline: event.date,
      dependencyIds: ['c-2'],
      done: false,
    },
    {
      id: 'c-6',
      phase: 'after',
      task: 'Reconcile vendor invoices against budget and archive receipts',
      owner: 'Finance Lead',
      priority: 'medium',
      deadline: addDaysISO(event.date, 3),
      dependencyIds: ['c-5'],
      done: false,
    },
    {
      id: 'c-7',
      phase: 'after',
      task: 'Send post-event feedback survey and thank-you notes to participants & volunteers',
      owner: 'Guest Experience',
      priority: 'low',
      deadline: addDaysISO(event.date, 2),
      dependencyIds: [],
      done: false,
    },
  ];

  const risks = [
    {
      id: 'r-1',
      severity: 'high',
      category: 'Finance',
      description:
        'All budget items are simulated planning estimates, not confirmed vendor quotes.',
      mitigation: 'Lock written quotes for venue and catering at least 10 days before the event.',
      addressed: false,
    },
    {
      id: 'r-2',
      severity: 'medium',
      category: 'Safety & Accessibility',
      description: `Venue seating, emergency egress, and accessibility for ${guests} guests require physical verification.`,
      mitigation: 'Perform an on-site walkthrough with the Safety Lead before opening doors.',
      addressed: false,
    },
    {
      id: 'r-3',
      severity: 'medium',
      category: 'Operations',
      description:
        profile === 'hackathon'
          ? 'Wi-Fi congestion or power strip overload during peak build hours.'
          : 'Registration queue congestion or AV mic failure during kickoff.',
      mitigation: 'Test peak capacity and keep spare power/AV backups ready on site.',
      addressed: false,
    },
  ];

  const assumptions = [
    `Budget estimates assume ${guests} confirmed attendees in INR.`,
    'Venue permits, power capacity, and local noise clearances must be verified with the venue host.',
    event.location
      ? `Local vendor pricing in ${event.location} may vary from baseline estimates.`
      : 'Location-specific vendor pricing has not been quoted yet.',
  ];

  return normalizePlan(
    {
      executiveSummary: `[Simulated Demo Plan] ${event.name || event.type} on ${event.date} for ${guests} guests within ${formatINR(budget)}.`,
      budget: budgetItems,
      schedule,
      checklist,
      risks,
      assumptions,
      contingencyRecommendation: `Maintain ${formatINR(finalContingency)} (${Math.round((finalContingency / budget) * 100)}%) in reserve until final catering headcount and AV vendor sign-off.`,
    },
    { preserveRawArithmetic: true }
  );
}

export function buildDemoDevilsAdvocateReview(plan, event, iteration) {
  const deterministic = validatePlan(plan, event);
  const findings = deterministic.findings
    .filter((f) => f.severity === 'blocking' || f.severity === 'warning')
    .map((f, i) => ({
      id: `sim-da-${iteration}-${i + 1}`,
      severity: f.severity,
      section: f.section,
      evidence: f.evidence,
      explanation: `[Simulated Audit] ${f.message}`,
      recommendedCorrection: f.recommendation,
      blocksApproval: f.blocksApproval,
      source: 'simulated-ai',
    }));

  if (iteration === 1 && !findings.some((f) => f.section === 'safety')) {
    findings.push({
      id: `sim-da-${iteration}-safety`,
      severity: 'blocking',
      section: 'safety',
      evidence:
        'Event-day checklist lacks an explicit pre-doors safety & accessibility walkthrough.',
      explanation:
        '[Simulated Audit] Large gatherings require explicit pre-opening verification of fire exits, first aid, and accessible routes.',
      recommendedCorrection:
        'Add a high-priority event-day safety and accessibility inspection task.',
      blocksApproval: true,
      source: 'simulated-ai',
    });
  }

  const hasBlockers = findings.some((f) => f.blocksApproval);
  return {
    approved: !hasBlockers,
    summary: hasBlockers
      ? `[Simulated Devil's Advocate] Rejected Round ${iteration} draft due to ${findings.filter((f) => f.blocksApproval).length} blocking issue(s); sending back to Workhorse.`
      : `[Simulated Devil's Advocate] Round ${iteration} passed deterministic and simulated operational checks.`,
    findings,
    additionalRisks: [],
    missingAssumptions: [],
  };
}

export function demoRefinePlan(currentPlan, rawEvent, instruction) {
  const event = cleanEventBrief(rawEvent);
  const plan = normalizePlan(currentPlan);
  const low = instruction.toLowerCase();

  let updatedEvent = { ...event };
  const changesSummary = [];

  const percentMatch = low.match(/(?:reduce|cut|lower|decrease).*?(\d{1,2})\s*%/);
  if (percentMatch) {
    const pct = Math.min(50, Math.max(5, Number(percentMatch[1])));
    const factor = (100 - pct) / 100;
    const newBudget = Math.max(100, Math.round(Number(event.budget) * factor));
    updatedEvent = cleanEventBrief({ ...event, budget: newBudget, briefConfirmed: true });
    const rebuilt = buildDemoWorkhorsePlan(updatedEvent, { introduceDefect: false });
    changesSummary.push(
      `Reduced total budget ceiling and allocations by ${pct}% to ${formatINR(newBudget)}.`
    );
    return { event: updatedEvent, plan: rebuilt, summary: changesSummary.join(' ') };
  }

  const guestMatch = low.match(/(\d+)\s*(?:guests?|people|students?|attendees?)/);
  if (guestMatch) {
    const newGuests = Math.max(1, Math.min(100000, Number(guestMatch[1])));
    updatedEvent = cleanEventBrief({ ...event, guests: newGuests, briefConfirmed: true });
    const rebuilt = buildDemoWorkhorsePlan(updatedEvent, { introduceDefect: false });
    changesSummary.push(
      `Rescaled catering, seating, and checklist capacity for ${newGuests} guests.`
    );
    return { event: updatedEvent, plan: rebuilt, summary: changesSummary.join(' ') };
  }

  if (/network|break|mingl/.test(low)) {
    const schedule = plan.schedule.map((slot) => ({ ...slot }));
    const idx = schedule.findIndex((s) => s.kind === 'break');
    if (idx >= 0) {
      schedule[idx].title = `${schedule[idx].title} & structured networking`;
      schedule[idx].description =
        `${schedule[idx].description} Added facilitated table prompts for attendee networking.`;
      changesSummary.push('Expanded break block with facilitated networking prompts.');
    }
    return {
      event: updatedEvent,
      plan: { ...plan, schedule },
      summary: changesSummary.join(' ') || 'Added networking focus to schedule.',
    };
  }

  if (/accessib|wheelchair|inclusiv/.test(low)) {
    const checklist = [...plan.checklist];
    if (!checklist.some((t) => /accessible seating|step-free|sign/i.test(t.task))) {
      checklist.unshift({
        id: `c-acc-${Date.now().toString(36).slice(-4)}`,
        phase: 'before',
        task: 'Verify step-free entry, accessible restrooms, seating sightlines, and quiet breakout zone',
        owner: 'Accessibility Coordinator',
        priority: 'high',
        deadline: subtractDaysISO(event.date, 7),
        dependencyIds: [],
        done: false,
      });
    }
    updatedEvent = cleanEventBrief({
      ...event,
      accessibilityNeeds:
        event.accessibilityNeeds || 'Step-free access, accessible restrooms, and quiet zone',
      briefConfirmed: true,
    });
    changesSummary.push('Added dedicated accessibility verification task and brief requirements.');
    return { event: updatedEvent, plan: { ...plan, checklist }, summary: changesSummary.join(' ') };
  }

  // Generic note addition in demo mode
  const notes = [event.notes, instruction.trim()].filter(Boolean).join(' | ').slice(0, 1500);
  updatedEvent = cleanEventBrief({
    ...event,
    notes,
    specialInstructions: notes,
    briefConfirmed: true,
  });
  const rebuilt = buildDemoWorkhorsePlan(updatedEvent, { introduceDefect: false });
  return {
    event: updatedEvent,
    plan: rebuilt,
    summary: `Applied simulated refinement request: "${instruction.trim().slice(0, 120)}".`,
  };
}
