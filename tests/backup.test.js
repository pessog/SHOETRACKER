import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/model.js';
import { serializeState, parseBackup } from '../js/backup.js';

const opts = { today: '2026-12-14' };

function sampleState() {
  let state = M.emptyState();
  let r = M.addShoe(state, { name: 'A', initialKm: '10.5', thresholdKm: '600' });
  state = r.state;
  const a = r.shoe;
  r = M.addShoe(state, { name: 'B', thresholdKm: '500' });
  state = r.state;
  const b = r.shoe;
  state = M.addRun(state, { date: '2026-12-01', note: 'n', entries: [{ shoeId: a.id, km: '8' }, { shoeId: b.id, km: '4.2' }] }, opts).state;
  state = M.setShoeStatus(state, b.id, 'retired');
  return { state, a, b };
}

test('export then import round trip keeps all data and totals', () => {
  const { state, a, b } = sampleState();
  const restored = parseBackup(serializeState(state));
  assert.deepEqual(restored.shoes, state.shoes);
  assert.deepEqual(restored.runs, state.runs);
  assert.equal(M.shoeStats(restored, a).totalKm, 18.5);
  assert.equal(M.shoeStats(restored, M.findShoe(restored, b.id)).totalKm, 4.2);
});

function mutate(fn) {
  const { state } = sampleState();
  const doc = JSON.parse(serializeState(state));
  fn(doc);
  return JSON.stringify(doc);
}

test('rejects malformed and invalid backups', () => {
  assert.throws(() => parseBackup('not json'), /JSON/);
  assert.throws(() => parseBackup('[]'), /מבנה/);
  assert.throws(() => parseBackup('null'), /מבנה/);
  assert.throws(() => parseBackup(mutate((d) => (d.schemaVersion = 2))), /גרסת/);
  assert.throws(() => parseBackup(mutate((d) => delete d.runs)), /חסרות/);
  assert.throws(
    () => parseBackup(mutate((d) => d.runs[0].entries.push({ shoeId: 'x', km: 1 }))),
    /אחת או שתיים/
  );
  assert.throws(() => parseBackup(mutate((d) => (d.runs[0].entries = []))), /אחת או שתיים/);
  assert.throws(() => parseBackup(mutate((d) => (d.runs[0].entries[0].shoeId = 'missing'))), /לא קיימת/);
  assert.throws(
    () => parseBackup(mutate((d) => (d.runs[0].entries[1].shoeId = d.runs[0].entries[0].shoeId))),
    /פעמיים/
  );
  assert.throws(() => parseBackup(mutate((d) => (d.shoes[1].id = d.shoes[0].id))), /כפול/);
  assert.throws(() => parseBackup(mutate((d) => d.runs.push({ ...d.runs[0] }))), /כפול/);
  assert.throws(() => parseBackup(mutate((d) => (d.runs[0].entries[0].km = 0))), /קילומטרים/);
  assert.throws(() => parseBackup(mutate((d) => (d.runs[0].entries[0].km = 1.25))), /קילומטרים/);
  assert.throws(() => parseBackup(mutate((d) => (d.runs[0].entries[0].km = '8'))), /קילומטרים/);
  assert.throws(() => parseBackup(mutate((d) => (d.runs[0].date = '2026-13-01'))), /תאריך/);
  assert.throws(() => parseBackup(mutate((d) => (d.shoes[0].status = 'x'))), /סטטוס/);
  assert.throws(() => parseBackup(mutate((d) => (d.shoes[0].thresholdKm = 5.5))), /סף/);
  assert.throws(() => parseBackup(mutate((d) => (d.shoes[0].name = ''))), /שם/);
});

test('accepts an empty backup', () => {
  const s = parseBackup(JSON.stringify({ schemaVersion: 1, shoes: [], runs: [] }));
  assert.deepEqual(s.shoes, []);
  assert.deepEqual(s.runs, []);
});
