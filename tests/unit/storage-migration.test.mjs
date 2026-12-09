import assert from 'node:assert/strict';
import test from 'node:test';
import {
  exportEventsBackupJson,
  loadStorageState,
  migrateEventRecord,
  parseAndValidateBackupJson,
  saveStorageState,
  STORAGE_KEY_V3,
} from '../../src/client/state.js';

function createMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

test('migrates legacy v2 localStorage records into v3 schema cleanly', () => {
  const v2Payload = [
    {
      id: 'legacy-1',
      event: { type: 'Tech fest', date: '2027-05-12', budget: 120000, guests: 300 },
      chat: [{ role: 'user', text: 'Tech fest for 300 students' }],
      plan: {
        budget: [{ name: 'Venue', amount: 40000 }],
        schedule: [{ start: '09:00', end: '11:00', title: 'Opening' }],
        checklist: [{ task: 'Book hall', owner: 'Ops', done: true }],
        risks: ['Power backup needed'],
      },
      issues: ['Budget overage'],
      mode: 'Demo',
      edited: false,
      updated: 1700000000000,
    },
  ];
  const storage = createMemoryStorage({
    'planorama.events.v2': JSON.stringify(v2Payload),
  });

  const loaded = loadStorageState(storage);
  assert.equal(loaded.status, 'migrated');
  assert.equal(loaded.events.length, 1);
  assert.equal(loaded.events[0].schemaVersion, 3);
  assert.equal(loaded.events[0].event.briefConfirmed, true);
  assert.equal(loaded.events[0].plan.checklist[0].done, true);
  assert.equal(loaded.events[0].aiFindings[0].explanation, 'Budget overage');
});

test('handles corrupted storage JSON and quota errors gracefully', () => {
  const corrupted = createMemoryStorage({ [STORAGE_KEY_V3]: '{broken json' });
  const loaded = loadStorageState(corrupted);
  assert.equal(loaded.status, 'corrupted-recovered');
  assert.equal(loaded.events.length, 1);

  const fullStorage = {
    setItem() {
      const e = new Error('Quota exceeded');
      e.name = 'QuotaExceededError';
      throw e;
    },
  };
  const saveRes = saveStorageState(loaded.events, loaded.activeId, fullStorage);
  assert.equal(saveRes.ok, false);
  assert.equal(saveRes.status, 'quota-exceeded');
});

test('export and import backup JSON validates schema and rejects bad payloads', () => {
  const rec = migrateEventRecord({
    id: 'evt-1',
    event: { type: 'Seminar', date: '2027-04-01', budget: 35000, guests: 80, briefConfirmed: true },
  });
  const exported = exportEventsBackupJson([rec], rec.id);
  const imported = parseAndValidateBackupJson(exported);
  assert.equal(imported.length, 1);
  assert.equal(imported[0].event.type, 'Seminar');

  assert.throws(() => parseAndValidateBackupJson(''));
  assert.throws(() => parseAndValidateBackupJson('not json'));
  assert.throws(() => parseAndValidateBackupJson(JSON.stringify({ events: [] })));
});

test('backup import and export strip unexpected secret fields and redact AIza key patterns', () => {
  const dirtyPayload = JSON.stringify({
    events: [
      {
        id: 'evt-secret-test',
        apiKey: 'AIzaSyFakeSecretKeyValue123456789012',
        geminiApiKey: 'secret-value',
        event: {
          type: 'Summit',
          date: '2027-06-15',
          budget: 50000,
          guests: 120,
          specialInstructions: 'Do not use AIzaSyFakeSecretKeyValue123456789012 in notes',
          briefConfirmed: true,
        },
        usage: {
          inputTokens: 100,
          outputTokens: 200,
          apiKey: 'AIzaSyAnotherKeyValue12345678901234',
        },
      },
    ],
  });

  const imported = parseAndValidateBackupJson(dirtyPayload);
  assert.equal(imported.length, 1);
  assert.equal('apiKey' in imported[0], false);
  assert.equal('geminiApiKey' in imported[0], false);
  assert.equal(imported[0].usage.inputTokens, 100);
  assert.equal('apiKey' in imported[0].usage, false);
  assert.equal(imported[0].event.specialInstructions.includes('AIza'), false);

  const reExported = exportEventsBackupJson(imported, imported[0].id);
  assert.equal(reExported.includes('AIzaSy'), false);
  assert.equal(reExported.includes('geminiApiKey'), false);
});
