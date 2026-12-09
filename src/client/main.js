import { DEFAULT_GEMINI_MODEL, FIELD_STATES, LIMITS } from '../../shared/constants.mjs';
import {
  cleanEventBrief,
  getLocalTodayISO,
  isBriefReadyForGeneration,
} from '../../shared/event-schema.mjs';
import {
  announceAssertive,
  announcePolite,
  initAccessibleFormValidation,
  initDialogLightDismiss,
  wireTablist,
} from './a11y.js';
import {
  ApiClientError,
  downloadPlaybookPdf,
  fetchConfig,
  requestPlanRefinement,
  sendIntakeTurn,
  streamPlanGeneration,
  testGeminiConnection,
} from './api.js';
import { el, openActionDialog, statusChip } from './dom.js';
import {
  createDebouncedSaver,
  createFreshEventRecord,
  exportEventsBackupJson,
  loadPreferences,
  loadStorageState,
  parseAndValidateBackupJson,
  savePreferences,
  saveStorageState,
} from './state.js';
import { renderIntakeView } from './views/intake.js';
import { initLandingShowcase } from './views/landing.js';
import { renderLibraryView } from './views/library.js';
import { renderWorkspaceView } from './views/workspace.js';
import { createVoiceController } from './voice.js';

// Transient session memory only — API keys are NEVER written to localStorage or exported files.
const sessionAuth = {
  mode: 'demo',
  apiKey: '',
  model: DEFAULT_GEMINI_MODEL,
  maxIterations: LIMITS.DEFAULT_MAX_ITERATIONS,
  serverKeyAvailable: false,
};

const storageInit = loadStorageState();
const prefs = loadPreferences();
sessionAuth.model = prefs.preferredModel || DEFAULT_GEMINI_MODEL;
sessionAuth.maxIterations = prefs.maxIterations || LIMITS.DEFAULT_MAX_ITERATIONS;

const appState = {
  events: storageInit.events,
  activeId: storageInit.activeId,
  storageStatus: storageInit.status,
  activeTab: 'overview',
  busy: false,
  activeController: null,
  searchQuery: '',
  filterMode: 'all',
  checklistState: { phase: 'all', sort: 'default' },
  refineState: { instruction: '', preview: null },
};

function getActive() {
  return appState.events.find((e) => e.id === appState.activeId) || appState.events[0];
}

function updateSaveStatusText(status) {
  const elStatus = document.getElementById('save-status');
  if (!elStatus) return;
  const map = {
    saved: 'Saved on this browser',
    migrated: 'Migrated & saved on this browser',
    'quota-exceeded': 'Storage full — keeping changes in memory; export JSON backup',
    'memory-only': 'Browser storage unavailable — changes kept in memory only',
    'corrupted-recovered': 'Recovered from corrupted storage; started clean session',
  };
  elStatus.textContent = map[status] || 'Saved on this browser';
}

const debouncedPersist = createDebouncedSaver(() => {
  const res = saveStorageState(appState.events, appState.activeId);
  appState.storageStatus = res.status;
  updateSaveStatusText(res.status);
}, 250);

function touchAndSave(immediate = false) {
  const active = getActive();
  if (active) active.updatedAt = Date.now();
  if (immediate) debouncedPersist.flush();
  else debouncedPersist.schedule();
}

function showStudioError(message, options = {}) {
  const banner = document.getElementById('studio-error');
  const textEl = document.getElementById('studio-error-text');
  const actionsEl = document.getElementById('studio-error-actions');
  if (!banner || !textEl || !actionsEl) return;

  if (!message) {
    banner.hidden = true;
    textEl.textContent = '';
    actionsEl.replaceChildren();
    return;
  }

  banner.hidden = false;
  textEl.textContent = message;
  actionsEl.replaceChildren();

  if (options.offerSettings) {
    actionsEl.append(
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        text: 'Open AI Settings',
        onClick: () => document.getElementById('settings-dialog').showModal(),
      })
    );
  }
  if (options.offerDemoFallback && sessionAuth.mode === 'gemini') {
    actionsEl.append(
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        text: 'Switch to Demo Simulation',
        onClick: () => {
          sessionAuth.mode = 'demo';
          showStudioError('');
          syncSettingsDialog();
          renderAll();
          announcePolite('Switched to Demo Simulation mode.');
        },
      })
    );
  }
  actionsEl.append(
    el('button', {
      type: 'button',
      className: 'btn btn-ghost btn-sm',
      text: 'Dismiss',
      onClick: () => showStudioError(''),
    })
  );
  announceAssertive(message);
}

function setBusy(isBusy, controller = null) {
  appState.busy = isBusy;
  appState.activeController = controller;
  const cancelBtn = document.getElementById('cancel-run-btn');
  if (cancelBtn) cancelBtn.hidden = !isBusy;
  for (const id of [
    'load-demo-btn',
    'new-event-btn',
    'intake-send-btn',
    'mic-btn',
    'open-settings-btn',
    'export-json-btn',
    'import-json-btn',
  ]) {
    const node = document.getElementById(id);
    if (node) node.disabled = isBusy;
  }
  renderAll();
}

function syncModeBadges() {
  const modeBadge = document.getElementById('mode-badge');
  const modelBadge = document.getElementById('model-badge');
  if (modeBadge) {
    const isGem = sessionAuth.mode === 'gemini';
    const next = statusChip(isGem ? 'Google Gemini AI' : 'Demo Simulation', isGem ? 'ok' : 'info');
    modeBadge.className = next.className;
    modeBadge.textContent = next.textContent;
  }
  if (modelBadge) {
    modelBadge.textContent =
      sessionAuth.mode === 'gemini' ? sessionAuth.model : 'deterministic-demo-v3';
  }
}

function renderAll() {
  const active = getActive();
  syncModeBadges();
  updateSaveStatusText(appState.storageStatus);

  renderLibraryView({
    events: appState.events,
    activeId: active.id,
    busy: appState.busy,
    searchQuery: appState.searchQuery,
    filterMode: appState.filterMode,
    onSelect: (id) => {
      appState.activeId = id;
      appState.refineState.preview = null;
      appState.activeTab = getActive().plan ? 'overview' : 'agents';
      showStudioError('');
      touchAndSave(true);
      renderAll();
    },
    onRename: (id, newName) => {
      const target = appState.events.find((e) => e.id === id);
      if (!target) return;
      target.event = cleanEventBrief({ ...target.event, name: newName });
      touchAndSave(true);
      renderAll();
      announcePolite(`Renamed event to ${newName}.`);
    },
    onDuplicate: (id) => {
      const src = appState.events.find((e) => e.id === id);
      if (!src) return;
      const copy = createFreshEventRecord({
        ...structuredClone(src),
        event: { ...src.event, name: `${src.event.name || src.event.type || 'Event'} (Copy)` },
      });
      appState.events.unshift(copy);
      appState.activeId = copy.id;
      touchAndSave(true);
      renderAll();
      announcePolite('Duplicated event.');
    },
    onDelete: (id) => {
      appState.events = appState.events.filter((e) => e.id !== id);
      if (!appState.events.length) appState.events.push(createFreshEventRecord());
      if (appState.activeId === id) appState.activeId = appState.events[0].id;
      touchAndSave(true);
      renderAll();
      announcePolite('Deleted saved event.');
    },
  });

  renderIntakeView({
    record: active,
    busy: appState.busy,
    onSelectCandidate: (field, value) => {
      const parsedVal = field === 'budget' || field === 'guests' ? Number(value) : value;
      active.event = cleanEventBrief({
        ...active.event,
        [field]: parsedVal,
        briefConfirmed: false,
        fieldStates: {
          ...active.event.fieldStates,
          [field]: { status: FIELD_STATES.VALID, reason: '', raw: '', candidates: [] },
        },
      });
      touchAndSave();
      renderAll();
    },
  });

  renderWorkspaceView({
    record: active,
    activeTab: appState.activeTab,
    busy: appState.busy,
    checklistState: appState.checklistState,
    refineState: appState.refineState,
    onSelectTab: (tab) => {
      appState.activeTab = tab;
      renderAll();
    },
    onFilterChange: (patch) => {
      Object.assign(appState.checklistState, patch);
      renderAll();
    },
    onMutate: ({ invalidateReview, rerender }) => {
      if (invalidateReview && active.plan) {
        active.edited = true;
      }
      touchAndSave();
      if (rerender) renderAll();
    },
    onRerunAudit: () => runAgentsPipeline({ confirmReplace: false }),
    onRequestRefine: handleRefineRequest,
    onApplyPreview: () => {
      if (!appState.refineState.preview) return;
      active.event = appState.refineState.preview.event;
      active.plan = appState.refineState.preview.plan;
      active.mode = appState.refineState.preview.mode;
      active.edited = appState.refineState.preview.mode === 'gemini';
      appState.refineState.preview = null;
      appState.activeTab = 'overview';
      touchAndSave(true);
      renderAll();
      announcePolite('Applied refined plan.');
    },
    onDiscardPreview: () => {
      appState.refineState.preview = null;
      renderAll();
    },
  });
}

function ensureGeminiCredentialsOrPrompt() {
  if (
    sessionAuth.mode === 'gemini' &&
    !sessionAuth.apiKey.trim() &&
    !sessionAuth.serverKeyAvailable
  ) {
    document.getElementById('settings-dialog').showModal();
    throw new ApiClientError(
      'Enter a Gemini API key in AI Settings, or switch to Demo Simulation.',
      {
        code: 'INVALID_KEY',
        status: 401,
      }
    );
  }
}

async function runAgentsPipeline({ confirmReplace = true } = {}) {
  const active = getActive();
  if (appState.busy) return;
  if (!isBriefReadyForGeneration(active.event)) {
    showStudioError('Please complete all four required fields and confirm your event brief first.');
    return;
  }

  if (confirmReplace && active.plan) {
    const res = await openActionDialog({
      title: 'Replace current event plan?',
      message:
        'Running the 3-agent planner again will replace the current draft and any manual edits.',
      confirmLabel: 'Regenerate plan',
      danger: true,
    });
    if (!res.confirmed) return;
  }

  showStudioError('');
  voice.stop();
  const controller = new AbortController();

  try {
    ensureGeminiCredentialsOrPrompt();
    active.trace = [];
    appState.activeTab = 'agents';
    appState.refineState.preview = null;
    setBusy(true, controller);
    announcePolite('Starting 3-agent event planning run.');

    const finalPayload = await streamPlanGeneration({
      mode: sessionAuth.mode,
      apiKey: sessionAuth.apiKey,
      model: sessionAuth.model,
      event: active.event,
      today: getLocalTodayISO(),
      maxIterations: sessionAuth.maxIterations,
      signal: controller.signal,
      onTrace(entry) {
        const existingIdx = active.trace.findIndex(
          (t) =>
            t.agent === entry.agent && t.stage === entry.stage && t.iteration === entry.iteration
        );
        if (existingIdx >= 0 && entry.status !== 'started') {
          active.trace[existingIdx] = entry;
        } else if (existingIdx < 0 || entry.status === 'started') {
          active.trace.push(entry);
        }
        renderWorkspaceView({
          record: active,
          activeTab: 'agents',
          busy: true,
          checklistState: appState.checklistState,
          refineState: appState.refineState,
          onSelectTab: () => {},
        });
      },
      onResult(payload) {
        active.blueprint = payload.blueprint;
        active.plan = payload.plan;
        active.aiFindings = payload.aiFindings || [];
        active.reviewSummary = payload.reviewSummary || '';
        active.approved = Boolean(payload.approved);
        active.mode = payload.mode;
        active.model = payload.model;
        active.usage = payload.usage || null;
        active.edited = false;
      },
    });

    appState.activeTab = 'overview';
    touchAndSave(true);
    announcePolite(
      finalPayload.approved
        ? 'Plan approved and ready in Overview.'
        : 'Planning completed with unresolved findings. Review the Risk & Review tab.'
    );
  } catch (err) {
    if (err.name === 'AbortError' || err.code === 'CANCELLED') {
      showStudioError('Agent run was cancelled.');
    } else {
      showStudioError(err.message, {
        offerSettings: err.code === 'INVALID_KEY' || err.code === 'QUOTA_EXCEEDED',
        offerDemoFallback: sessionAuth.mode === 'gemini',
      });
    }
  } finally {
    setBusy(false, null);
  }
}

async function handleRefineRequest(instructionText) {
  const active = getActive();
  if (appState.busy || !active.plan) return;
  const text = String(instructionText || '').trim();
  if (!text) {
    showStudioError('Enter a targeted refinement instruction first.');
    return;
  }

  showStudioError('');
  const controller = new AbortController();
  try {
    ensureGeminiCredentialsOrPrompt();
    setBusy(true, controller);
    const res = await requestPlanRefinement({
      mode: sessionAuth.mode,
      apiKey: sessionAuth.apiKey,
      model: sessionAuth.model,
      event: active.event,
      plan: active.plan,
      instruction: text,
      today: getLocalTodayISO(),
      signal: controller.signal,
    });
    appState.refineState.instruction = text;
    appState.refineState.preview = res;
    announcePolite('Proposed refinement preview is ready.');
  } catch (err) {
    if (err.name !== 'AbortError') {
      showStudioError(err.message, {
        offerSettings: err.code === 'INVALID_KEY',
        offerDemoFallback: sessionAuth.mode === 'gemini',
      });
    }
  } finally {
    setBusy(false, null);
  }
}

// Voice setup
const voice = createVoiceController({
  onTranscript(text) {
    const replyEl = document.getElementById('intake-reply');
    if (replyEl) replyEl.value = text;
  },
  onStatus(msg) {
    const statusEl = document.getElementById('voice-status');
    if (statusEl) statusEl.textContent = msg;
  },
  onListeningChange(listening) {
    const micBtn = document.getElementById('mic-btn');
    if (micBtn) {
      micBtn.classList.toggle('is-listening', listening);
      micBtn.setAttribute('aria-pressed', listening ? 'true' : 'false');
      micBtn.textContent = listening ? 'Mic: Stop' : 'Mic: Start';
    }
  },
});

function bindInputs() {
  // Required fields edit directly
  for (const field of ['type', 'date', 'budget', 'guests']) {
    const elInput = document.getElementById(`field-${field}`);
    if (!elInput) continue;
    elInput.addEventListener('input', () => {
      const active = getActive();
      const rawVal = elInput.value;
      const val =
        field === 'budget' || field === 'guests' ? (rawVal === '' ? '' : Number(rawVal)) : rawVal;
      active.event = cleanEventBrief({
        ...active.event,
        [field]: val,
        briefConfirmed: false,
        fieldStates: { ...active.event.fieldStates, [field]: undefined },
      });
      touchAndSave();
      renderIntakeView({ record: active, busy: appState.busy, onSelectCandidate: () => {} });
    });
  }

  // Optional fields
  const optMap = [
    ['name', 'field-name'],
    ['location', 'field-location'],
    ['durationHours', 'field-duration'],
    ['venuePreference', 'field-venue'],
    ['audienceType', 'field-audience'],
    ['dietaryNeeds', 'field-dietary'],
    ['accessibilityNeeds', 'field-accessibility'],
    ['equipmentNeeds', 'field-equipment'],
    ['specialInstructions', 'field-notes'],
    ['priorities', 'field-priorities'],
  ];
  for (const [field, id] of optMap) {
    const elInput = document.getElementById(id);
    if (!elInput) continue;
    elInput.addEventListener('input', () => {
      const active = getActive();
      const val = elInput.value;
      active.event = cleanEventBrief({
        ...active.event,
        [field]: val,
        ...(field === 'specialInstructions' ? { notes: val } : {}),
      });
      touchAndSave();
    });
  }
}

function syncSettingsDialog() {
  const modeSel = document.getElementById('setting-mode');
  const keyInput = document.getElementById('setting-key');
  const modelSel = document.getElementById('setting-model');
  const iterInput = document.getElementById('setting-iterations');
  const noteEl = document.getElementById('server-key-note');

  if (modeSel) modeSel.value = sessionAuth.mode;
  if (keyInput) {
    keyInput.value = sessionAuth.apiKey;
    keyInput.disabled = sessionAuth.mode !== 'gemini';
  }
  if (modelSel) modelSel.value = sessionAuth.model;
  if (iterInput) iterInput.value = String(sessionAuth.maxIterations);
  if (noteEl) {
    noteEl.textContent = sessionAuth.serverKeyAvailable
      ? 'A deployment-managed GEMINI_API_KEY is available on the server; pasting a personal key overrides it for this tab only.'
      : 'No server key configured. Paste a Gemini API key to use Gemini AI mode, or use Demo Simulation.';
  }
}

function bindEvents() {
  initLandingShowcase();
  initAccessibleFormValidation(document);
  initDialogLightDismiss(document);
  bindInputs();

  wireTablist(document.getElementById('ws-tablist'), (tab) => {
    appState.activeTab = tab;
    renderAll();
  });

  // Voice controls
  const voiceLangEl = document.getElementById('voice-lang');
  if (voiceLangEl) {
    voiceLangEl.value = prefs.voiceLang;
    voice.setLanguage(prefs.voiceLang);
    voiceLangEl.addEventListener('change', () => {
      voice.setLanguage(voiceLangEl.value);
      savePreferences({ ...prefs, voiceLang: voiceLangEl.value });
    });
  }

  const ttsBtn = document.getElementById('tts-toggle-btn');
  if (ttsBtn) {
    let speakEnabled = prefs.speakReplies;
    voice.setSpeakReplies(speakEnabled);
    const updateTts = () => {
      ttsBtn.setAttribute('aria-pressed', speakEnabled ? 'true' : 'false');
      ttsBtn.textContent = `Voice readback: ${speakEnabled ? 'On' : 'Off'}`;
    };
    updateTts();
    ttsBtn.addEventListener('click', () => {
      speakEnabled = !speakEnabled;
      voice.setSpeakReplies(speakEnabled);
      savePreferences({ ...prefs, speakReplies: speakEnabled });
      updateTts();
    });
  }

  const micBtn = document.getElementById('mic-btn');
  if (micBtn) {
    if (!voice.isSupported()) {
      const vs = document.getElementById('voice-status');
      if (vs)
        vs.textContent =
          'Voice recognition is not supported in this browser. Type or edit the fields below.';
    }
    micBtn.addEventListener('click', () => {
      const replyEl = document.getElementById('intake-reply');
      voice.start(replyEl?.value || '');
    });
  }

  // Conversational intake form (IME-safe Enter submit on textarea with Ctrl/Meta or button click)
  const intakeForm = document.getElementById('intake-form');
  const intakeReply = document.getElementById('intake-reply');
  if (intakeReply) {
    intakeReply.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        intakeForm?.requestSubmit();
      }
    });
  }

  intakeForm?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (appState.busy) return;
    const active = getActive();
    const text = intakeReply?.value.trim() || '';
    if (!text) return;

    showStudioError('');
    voice.stop();
    const controller = new AbortController();
    try {
      ensureGeminiCredentialsOrPrompt();
      setBusy(true, controller);
      active.chat.push({ role: 'user', text });
      intakeReply.value = '';

      const res = await sendIntakeTurn({
        mode: sessionAuth.mode,
        apiKey: sessionAuth.apiKey,
        model: sessionAuth.model,
        text,
        event: active.event,
        today: getLocalTodayISO(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        signal: controller.signal,
      });

      active.event = res.event;
      active.chat.push({ role: 'assistant', text: res.question });
      if (active.plan) active.edited = true;
      touchAndSave(true);
      voice.speak(res.question);
      announcePolite(res.question);
    } catch (err) {
      if (intakeReply && !intakeReply.value) intakeReply.value = text;
      showStudioError(err.message, {
        offerSettings: err.code === 'INVALID_KEY' || err.code === 'QUOTA_EXCEEDED',
        offerDemoFallback: sessionAuth.mode === 'gemini',
      });
    } finally {
      setBusy(false, null);
    }
  });

  // Brief confirmation & Generation
  document.getElementById('confirm-brief-btn')?.addEventListener('click', () => {
    const active = getActive();
    active.event = cleanEventBrief({ ...active.event, briefConfirmed: true });
    touchAndSave(true);
    renderAll();
    announcePolite('Event brief confirmed.');
  });

  document
    .getElementById('generate-plan-btn')
    ?.addEventListener('click', () => runAgentsPipeline({ confirmReplace: true }));
  document
    .getElementById('cancel-run-btn')
    ?.addEventListener('click', () => appState.activeController?.abort());

  // PDF Download
  document.getElementById('download-pdf-btn')?.addEventListener('click', async () => {
    const active = getActive();
    if (!active.plan || appState.busy) return;
    showStudioError('');
    try {
      const blob = await downloadPlaybookPdf({
        event: active.event,
        plan: active.plan,
        aiFindings: active.aiFindings,
        mode: active.mode || sessionAuth.mode,
        edited: active.edited,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Planorama-${(active.event.name || active.event.type || 'playbook').replace(/[^a-z0-9]+/gi, '-')}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      announcePolite('Downloaded Planorama Event Playbook PDF.');
    } catch (err) {
      showStudioError(err.message);
    }
  });

  // Library actions
  document.getElementById('new-event-btn')?.addEventListener('click', () => {
    const fresh = createFreshEventRecord();
    appState.events.unshift(fresh);
    appState.activeId = fresh.id;
    appState.refineState.preview = null;
    appState.activeTab = 'overview';
    touchAndSave(true);
    renderAll();
  });

  const loadSampleHackathon = () => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    const isoDate = getLocalTodayISO(d);
    const sample = createFreshEventRecord({
      event: {
        type: 'College hackathon',
        name: 'Campus BuildHack 2027',
        date: isoDate,
        budget: 80000,
        guests: 150,
        location: 'Campus Auditorium & Labs',
        durationHours: 10,
        venuePreference: 'Indoor auditorium with power drops',
        audienceType: 'Undergraduate student developers',
        dietaryNeeds: 'Vegetarian & vegan meals',
        accessibilityNeeds: 'Step-free access, accessible washrooms, quiet zone',
        equipmentNeeds: 'High-density Wi-Fi, projector, 2 mics, extension boards',
        priorities: ['Stay within ₹80,000', 'Reliable Wi-Fi & power', 'Safety & accessibility'],
        specialInstructions: 'Include mentor office hours and demo showcase.',
        briefConfirmed: true,
      },
      chat: [
        {
          role: 'user',
          text: `Organize a college hackathon for 150 students on ${isoDate} with a budget of eighty thousand rupees.`,
        },
        {
          role: 'assistant',
          text: 'Sample hackathon brief loaded and confirmed. Click "Run 3-Agent Planners" to watch Mastermind, Workhorse, and Devil\'s Advocate collaborate.',
        },
      ],
    });
    appState.events.unshift(sample);
    appState.activeId = sample.id;
    sessionAuth.mode = 'demo';
    appState.refineState.preview = null;
    syncSettingsDialog();
    touchAndSave(true);
    renderAll();
    document.getElementById('workspace')?.scrollIntoView();
    announcePolite('Loaded 150-guest, ₹80,000 College Hackathon sample scenario in Demo mode.');
  };

  document.getElementById('hero-demo-btn')?.addEventListener('click', loadSampleHackathon);
  document.getElementById('load-demo-btn')?.addEventListener('click', loadSampleHackathon);

  document.getElementById('library-search')?.addEventListener('input', (ev) => {
    appState.searchQuery = ev.target.value;
    renderAll();
  });
  document.getElementById('library-filter')?.addEventListener('change', (ev) => {
    appState.filterMode = ev.target.value;
    renderAll();
  });

  // JSON Export / Import
  document.getElementById('export-json-btn')?.addEventListener('click', () => {
    const json = exportEventsBackupJson(appState.events, appState.activeId);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `planorama-backup-${getLocalTodayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announcePolite('Exported JSON backup of saved events.');
  });

  const importInput = document.getElementById('import-json-input');
  document.getElementById('import-json-btn')?.addEventListener('click', () => importInput?.click());
  importInput?.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseAndValidateBackupJson(text);
      const existingIds = new Set(appState.events.map((e) => e.id));
      for (const rec of imported) {
        if (existingIds.has(rec.id)) rec.id = `${rec.id}-imp`;
        appState.events.unshift(rec);
      }
      appState.activeId = imported[0].id;
      touchAndSave(true);
      renderAll();
      announcePolite(`Imported ${imported.length} event(s) from backup.`);
    } catch (err) {
      showStudioError(`Import failed: ${err.message}`);
    }
  });

  // Settings Dialog
  const settingsDialog = document.getElementById('settings-dialog');
  document.getElementById('open-settings-btn')?.addEventListener('click', () => {
    syncSettingsDialog();
    settingsDialog?.showModal();
  });

  document.getElementById('setting-mode')?.addEventListener('change', (ev) => {
    sessionAuth.mode = ev.target.value === 'gemini' ? 'gemini' : 'demo';
    const keyInput = document.getElementById('setting-key');
    if (keyInput) keyInput.disabled = sessionAuth.mode !== 'gemini';
    syncModeBadges();
  });

  document.getElementById('setting-key')?.addEventListener('input', (ev) => {
    sessionAuth.apiKey = ev.target.value;
  });

  document.getElementById('setting-model')?.addEventListener('change', (ev) => {
    sessionAuth.model = ev.target.value;
    savePreferences({
      ...prefs,
      preferredModel: sessionAuth.model,
      maxIterations: sessionAuth.maxIterations,
    });
    syncModeBadges();
  });

  document.getElementById('setting-iterations')?.addEventListener('change', (ev) => {
    const n = Math.max(
      LIMITS.MAX_ITERATIONS_MIN,
      Math.min(LIMITS.MAX_ITERATIONS_MAX, Math.round(Number(ev.target.value) || 3))
    );
    sessionAuth.maxIterations = n;
    ev.target.value = String(n);
    savePreferences({ ...prefs, preferredModel: sessionAuth.model, maxIterations: n });
  });

  document.getElementById('toggle-key-visibility')?.addEventListener('click', (ev) => {
    const keyInput = document.getElementById('setting-key');
    if (!keyInput) return;
    const isHidden = keyInput.type === 'password';
    keyInput.type = isHidden ? 'text' : 'password';
    ev.currentTarget.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
    ev.currentTarget.textContent = isHidden ? 'Hide' : 'Show';
  });

  document.getElementById('clear-key-btn')?.addEventListener('click', () => {
    sessionAuth.apiKey = '';
    const keyInput = document.getElementById('setting-key');
    if (keyInput) keyInput.value = '';
    const connStatus = document.getElementById('connection-status');
    if (connStatus) connStatus.textContent = 'API key cleared from session memory.';
  });

  document.getElementById('test-connection-btn')?.addEventListener('click', async () => {
    const connStatus = document.getElementById('connection-status');
    if (connStatus) connStatus.textContent = 'Testing connection...';
    try {
      const res = await testGeminiConnection({
        apiKey: sessionAuth.apiKey,
        model: sessionAuth.model,
      });
      if (connStatus) {
        connStatus.textContent = `Connected to ${res.model} (${res.latencyMs}ms).`;
      }
    } catch (err) {
      if (connStatus) {
        connStatus.textContent = `Connection failed: ${err.message}`;
      }
    }
  });

  settingsDialog?.addEventListener('close', () => {
    settingsDialog.returnValue = '';
    renderAll();
  });

  window.addEventListener('beforeunload', () => debouncedPersist.flush());
}

// Initialize
bindEvents();
fetchConfig()
  .then((cfg) => {
    sessionAuth.serverKeyAvailable = Boolean(cfg.serverKey);
    if (!prefs.preferredModel && cfg.defaultModel) sessionAuth.model = cfg.defaultModel;
    if (cfg.serverKey) sessionAuth.mode = 'gemini';
    syncSettingsDialog();
    renderAll();
  })
  .catch(() => {
    renderAll();
  });
renderAll();
