// A daily cutoff that skips days needs the caller to state how many, so that
// a wrong clock reading alone cannot move the registry's private clock for
// good. The check shows only that the caller agrees with itself.
// Synthetic data only. No voting rule or lease rule is involved.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {fixture, START} = require('./support/fixtures.cjs');
const {DAY, trust} = require('../reference/proofs.cjs');

const midnight = START + DAY;
const refused = missed => ({code: 'ERR_CUTOFF_GAP', missed, message: /Nothing was changed/});
const withheld = {code: 'ERR_CUTOFF_WITHHELD'};

function setup(t) {
  const f = fixture();
  t.after(f.cleanup);
  for (let i = 0; i < 3; i++) {
    f.records.enroll(...f.credential(i));
    f.records.edit(...f.edit(i, 0, i === 0 ? 'OFF' : 'ON'));
  }
  return f;
}
function read(path, sql) {
  const db = new DatabaseSync(path, {readOnly: true});
  try { return db.prepare(sql).all().map(row => ({...row})); } finally { db.close(); }
}
// Everything the registry keeps, as one comparable value.
const stored = f => JSON.stringify([
  ...['clock', 'totals', 'missed_cutoffs', 'withheld_days', 'held_revocations', 'held_edits']
    .map(table => read(f.file, 'SELECT * FROM ' + table)),
  read(f.file, 'SELECT tag, serial, revoked, revision FROM members ORDER BY tag'),
  read(f.file + '.redo.sqlite', 'SELECT * FROM pending')]);

test('a cutoff far in the future is refused and changes nothing', t => {
  const f = setup(t);
  const r = f.records;
  const first = r.closeDay(midnight);
  const before = stored(f);
  for (const ahead of [2, 3, 400]) {
    assert.throws(() => r.closeDay(midnight + ahead * DAY + 5), refused(ahead - 1), ahead + ' days after the last count');
    assert.equal(stored(f), before, ahead + ' days after the last count');
  }
  // Work continues at the actual time, and the actual next day is counted.
  assert.equal(r.edit(...f.edit(1, 1, 'WITHDRAW', midnight + 60000)), 2);
  const second = r.closeDay(midnight + DAY);
  assert.deepEqual([second.day, second.eligible, second.cast, second.off, second.previous],
    [first.day + 1, 3, 2, 1, first.tip]);
  assert.deepEqual(r.history(), [first, second]);
});

test('the stated number of missed days must be exact', t => {
  const f = setup(t);
  const r = f.records;
  r.closeDay(midnight);
  const before = stored(f);
  const at = midnight + 3 * DAY + 100; // two whole days went by without a count
  for (const stated of [0, 1, 3, 400]) assert.throws(() => r.closeDay(at, stated), refused(2), 'stated ' + stated);
  for (const stated of [-1, 1.5, '2', null, NaN]) assert.throws(() => r.closeDay(at, stated), /cutoff/, 'stated ' + String(stated));
  // An ordinary next-day cutoff has no missed day to state.
  assert.throws(() => r.closeDay(midnight + DAY, 1), refused(0));
  assert.equal(stored(f), before);
});

test('a stated gap is recorded once and the days stay withheld', t => {
  const f = setup(t);
  const r = f.records;
  const first = r.closeDay(midnight);
  const at = midnight + 3 * DAY + 100;
  assert.throws(() => r.closeDay(at, 2), {...withheld, day: first.day + 3});
  assert.deepEqual(read(f.file, 'SELECT firstDay, lastDay, observed FROM missed_cutoffs'),
    [{firstDay: first.day + 1, lastDay: first.day + 3, observed: at}]);
  // The same call again reports the same gap and records nothing new.
  assert.throws(() => r.closeDay(at, 2), {...withheld, day: first.day + 3});
  assert.equal(read(f.file, 'SELECT * FROM missed_cutoffs').length, 1);
  // Members can still withdraw, and no count is invented for the missed days.
  assert.equal(r.edit(...f.edit(1, 1, 'WITHDRAW', at + 1)), 2);
  assert.throws(() => r.closeDay(at + DAY), {...withheld, day: first.day + 4});
  assert.deepEqual(r.history(), [first]);
});

test('a refused cutoff leaves nothing for recovery to act on later', t => {
  const f = setup(t);
  const r = f.records;
  r.closeDay(midnight);
  assert.throws(() => r.closeDay(midnight + 400 * DAY), refused(399));
  assert.deepEqual(read(f.file + '.redo.sqlite', 'SELECT * FROM pending'), []);
  // A later interrupted write is recovered at its own time, not 400 days ahead.
  const cfg = f.witness(f.file);
  const {registry} = require('../reference/registry.cjs');
  const lossy = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, {...cfg, exchange: request => {
    if (request.next) throw new Error('request lost');
    return cfg.exchange(request);
  }});
  try { assert.throws(() => lossy.edit(...f.edit(2, 1, 'WITHDRAW', midnight + 1000)), /request lost/); }
  finally { lossy.close(); }
  assert.equal(r.edit(...f.edit(2, 1, 'WITHDRAW', midnight + 2000)), 2);
  assert.equal(r.closeDay(midnight + DAY).cast, 2);
});
