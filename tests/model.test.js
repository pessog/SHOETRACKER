import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/model.js';

const TODAY = '2026-12-14';
const opts = { today: TODAY };

function setup() {
  let state = M.emptyState();
  let r = M.addShoe(state, { name: 'Pegasus', brand: 'Nike', model: '41', initialKm: '100', thresholdKm: '600' });
  state = r.state;
  const a = r.shoe;
  r = M.addShoe(state, { name: 'Novablast', initialKm: '', thresholdKm: '500' });
  state = r.state;
  const b = r.shoe;
  return { state, a, b };
}

test('parseTenths accepts at most one decimal and comma separator', () => {
  assert.equal(M.parseTenths('5'), 50);
  assert.equal(M.parseTenths('5.5'), 55);
  assert.equal(M.parseTenths('5,5'), 55);
  assert.equal(M.parseTenths('5.'), 50);
  assert.equal(M.parseTenths('.5'), 5);
  assert.equal(M.parseTenths(' 12.3 '), 123);
  assert.equal(M.parseTenths('5.25'), null);
  assert.equal(M.parseTenths('-3'), null);
  assert.equal(M.parseTenths('abc'), null);
  assert.equal(M.parseTenths(''), null);
  assert.equal(M.parseTenths('1e3'), null);
  assert.equal(M.parseTenths('5,5,5'), null);
});

test('shoe validation', () => {
  const s = M.emptyState();
  assert.throws(() => M.addShoe(s, { name: '  ', thresholdKm: '600' }), /שם/);
  assert.throws(() => M.addShoe(s, { name: 'x', thresholdKm: '' }), /סף/);
  assert.throws(() => M.addShoe(s, { name: 'x', thresholdKm: '0' }), /שלם/);
  assert.throws(() => M.addShoe(s, { name: 'x', thresholdKm: '600.5' }), /שלם/);
  assert.throws(() => M.addShoe(s, { name: 'x', initialKm: '-1', thresholdKm: '600' }), /קודמים/);
  assert.throws(() => M.addShoe(s, { name: 'x', initialKm: '10.55', thresholdKm: '600' }), /קודמים/);
  assert.throws(() => M.addShoe(s, { name: 'x', initialKm: '600', thresholdKm: '600' }), /גדול מהקילומטרים/);
  assert.throws(() => M.addShoe(s, { name: 'x', initialKm: '700', thresholdKm: '600' }), /גדול מהקילומטרים/);
  const { shoe } = M.addShoe(s, { name: ' x ', initialKm: '599.9', thresholdKm: '600' });
  assert.equal(shoe.name, 'x');
  assert.equal(shoe.initialKm, 599.9);
  assert.equal(shoe.status, 'active');
  assert.equal(shoe.brand, '');
});

test('run validation: km, count, duplicates, dates', () => {
  const { state, a, b } = setup();
  const run = (entries, date = TODAY) => M.addRun(state, { date, entries }, opts);

  assert.throws(() => run([]), /לפחות נעל אחת/);
  assert.throws(() => run([{ shoeId: '', km: '' }]), /לפחות נעל אחת/);
  assert.throws(() => run([{ shoeId: a.id, km: '0' }]), /גדול מ 0/);
  assert.throws(() => run([{ shoeId: a.id, km: '-2' }]), /גדול מ 0/);
  assert.throws(() => run([{ shoeId: a.id, km: '5.25' }]), /ספרה אחת/);
  assert.throws(() => run([{ shoeId: a.id, km: 'abc' }]), /גדול מ 0/);
  assert.throws(() => run([{ shoeId: a.id, km: '' }]), /גדול מ 0/);
  assert.throws(() => run([{ shoeId: '', km: '5' }]), /יש לבחור נעל/);
  assert.throws(() => run([{ shoeId: a.id, km: '5' }, { shoeId: a.id, km: '3' }]), /פעמיים/);
  assert.throws(
    () => run([{ shoeId: a.id, km: '5' }, { shoeId: b.id, km: '3' }, { shoeId: 'z', km: '1' }]),
    /עד שתי נעליים/
  );
  assert.throws(() => run([{ shoeId: 'missing', km: '5' }]), /לא נמצאה/);
  assert.throws(() => run([{ shoeId: a.id, km: '5' }], '2026-12-15'), /עתידי/);
  assert.throws(() => run([{ shoeId: a.id, km: '5' }], '2026-02-30'), /תאריך תקין/);
  assert.throws(() => run([{ shoeId: a.id, km: '5' }], ''), /תאריך תקין/);

  const ok = run([{ shoeId: a.id, km: '8' }, { shoeId: b.id, km: '4,5' }]);
  assert.deepEqual(ok.run.entries, [{ shoeId: a.id, km: 8 }, { shoeId: b.id, km: 4.5 }]);
  assert.equal(M.runTotalKm(ok.run), 12.5);
});

test('totals are derived and update after edit and delete', () => {
  let { state, a, b } = setup();
  let r = M.addRun(state, { date: '2026-12-01', entries: [{ shoeId: a.id, km: '8' }, { shoeId: b.id, km: '4' }] }, opts);
  state = r.state;
  const runId = r.run.id;

  assert.equal(M.shoeStats(state, a).totalKm, 108);
  assert.equal(M.shoeStats(state, b).totalKm, 4);

  // Two shoes -> one shoe
  state = M.updateRun(state, runId, { date: '2026-12-01', entries: [{ shoeId: b.id, km: '10' }] }, opts);
  assert.equal(M.shoeStats(state, a).totalKm, 100);
  assert.equal(M.shoeStats(state, b).totalKm, 10);

  state = M.deleteRun(state, runId);
  assert.equal(M.shoeStats(state, b).totalKm, 0);
  assert.equal(M.shoeStats(state, a).totalKm, 100);
  assert.throws(() => M.deleteRun(state, runId), /לא נמצאה/);
});

test('status boundaries at exactly 80% and 100%', () => {
  assert.equal(M.statusFor(0, 500), 'ok');
  assert.equal(M.statusFor(3999, 500), 'ok'); // 399.9 km
  assert.equal(M.statusFor(4000, 500), 'warning'); // 400 km = 80%
  assert.equal(M.statusFor(4999, 500), 'warning'); // 499.9 km
  assert.equal(M.statusFor(5000, 500), 'replace'); // 100%
  assert.equal(M.statusFor(9000, 500), 'replace');
  // threshold where 80% is not a whole tenth: 80% of 333 = 266.4
  assert.equal(M.statusFor(2663, 333), 'ok');
  assert.equal(M.statusFor(2664, 333), 'warning');
});

test('deleting a run moves a shoe from replace back to warning', () => {
  let { state, b } = setup(); // b threshold 500
  state = M.addRun(state, { date: '2026-12-01', entries: [{ shoeId: b.id, km: '450' }] }, opts).state;
  const r = M.addRun(state, { date: '2026-12-02', entries: [{ shoeId: b.id, km: '60' }] }, opts);
  state = r.state;
  assert.equal(M.shoeStats(state, b).status, 'replace');
  assert.equal(M.shoeStats(state, b).remainingKm, -10);
  state = M.deleteRun(state, r.run.id);
  assert.equal(M.shoeStats(state, b).status, 'warning');
  assert.equal(M.shoeStats(state, b).remainingKm, 50);
});

test('no floating point drift over many 0.1 km runs', () => {
  let { state, b } = setup();
  for (let i = 0; i < 1000; i++) {
    state = M.addRun(state, { date: TODAY, entries: [{ shoeId: b.id, km: '0.1' }] }, opts).state;
  }
  assert.equal(M.shoeStats(state, b).totalKm, 100);
  assert.equal(M.draftTotalKm(['0.1', '0.2']), 0.3);
  assert.equal(M.draftTotalKm(['abc', '2.5']), 2.5);
});

test('retired shoes: hidden from new runs, allowed when editing a run that has them', () => {
  let { state, a, b } = setup();
  const r = M.addRun(state, { date: '2026-12-01', entries: [{ shoeId: a.id, km: '5' }] }, opts);
  state = r.state;
  state = M.setShoeStatus(state, a.id, 'retired');

  assert.deepEqual(M.activeShoes(state).map((s) => s.id), [b.id]);
  assert.throws(() => M.addRun(state, { date: TODAY, entries: [{ shoeId: a.id, km: '5' }] }, opts), /בפרישה/);

  state = M.updateRun(state, r.run.id, { date: '2026-12-01', entries: [{ shoeId: a.id, km: '6' }] }, opts);
  assert.equal(M.shoeStats(state, a).totalKm, 106);

  // History kept
  assert.equal(M.countRunsForShoe(state, a.id), 1);

  // Reactivate
  state = M.setShoeStatus(state, a.id, 'active');
  assert.ok(M.activeShoes(state).some((s) => s.id === a.id));
});

test('deleting a shoe is blocked while it has runs', () => {
  let { state, a, b } = setup();
  state = M.addRun(state, { date: TODAY, entries: [{ shoeId: a.id, km: '5' }] }, opts).state;
  assert.throws(() => M.deleteShoe(state, a.id), /לפרישה/);
  state = M.deleteShoe(state, b.id);
  assert.equal(state.shoes.length, 1);
});

test('editing a shoe recalculates stats from the new initial km and threshold', () => {
  let { state, a } = setup();
  state = M.updateShoe(state, a.id, { name: 'Pegasus', initialKm: '450', thresholdKm: '500' });
  const s = M.findShoe(state, a.id);
  assert.equal(M.shoeStats(state, s).status, 'warning');
  assert.equal(s.createdAt, a.createdAt);
  assert.equal(s.status, 'active');
});

test('sorting runs and last used shoe', () => {
  let { state, a, b } = setup();
  state = M.addRun(state, { date: '2026-12-10', entries: [{ shoeId: a.id, km: '5' }] }, opts).state;
  state = M.addRun(state, { date: '2026-12-01', entries: [{ shoeId: b.id, km: '5' }] }, opts).state;
  const sorted = M.sortedRuns(state);
  assert.equal(sorted[0].date, '2026-12-10');
  assert.equal(M.lastUsedActiveShoeId(state), b.id);
  state = M.setShoeStatus(state, b.id, 'retired');
  assert.equal(M.lastUsedActiveShoeId(state), a.id);
});
