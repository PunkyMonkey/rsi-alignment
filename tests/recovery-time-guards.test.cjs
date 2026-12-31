// When recovery sets an interrupted request aside, it also takes over the time
// that request carried. A journal entry with an impossible time must be
// refused, or a damaged or forged entry could move the private clock back and
// reopen a closed day. The entries here are written the way the registry writes
// them, with a time it would never have produced. Synthetic data only.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {fixture, START} = require('./support/fixtures.cjs');
const {DAY, signAs} = require('../reference/proofs.cjs');
const {journal, CUTOFF} = require('../reference/redo.cjs');
const {privateState} = require('../reference/private-state.cjs');

const noon = START + DAY / 2;

function setup(t) {
  const f = fixture();
  t.after(f.cleanup);
  for (let i = 0; i < 3; i++) f.records.enroll(...f.credential(i));
  for (let i = 0; i < 3; i++) f.records.edit(...f.edit(i, 0, 'OFF', noon));
  return f;
}
function read(path, sql) {
  const db = new DatabaseSync(path, {readOnly: true});
  try { return db.prepare(sql).all().map(row => ({...row})); } finally { db.close(); }
}
const clock = f => read(f.file, 'SELECT seen, day FROM clock')[0];
// Put one entry in the journal for the registry's current version.
function plant(f, retry, observed) {
  const [anchor] = read(f.file + '.checkpoint.sqlite', 'SELECT stream, publicKey, generation, tip, evidence FROM anchor');
  const slot = journal(f.file + '.redo.sqlite', false);
  try { slot.prepare(anchor, 'f'.repeat(64), new Uint8Array(0), {retry, observed}); } finally { slot.close(); }
}
function revocation(f, i = 0) {
  const fields = [f.holders[i].id, 1];
  const box = privateState(f.secret);
  try { return box.retryId('revoke', fields) + ':' + signAs(f.issuers[0], 'revoke', fields).signature; }
  finally { box.clear(); }
}
const stored = f => JSON.stringify([clock(f), read(f.file, 'SELECT * FROM held_revocations'),
  read(f.file, 'SELECT * FROM revocation_proofs'), read(f.file, 'SELECT tag, revoked, revision FROM members ORDER BY tag')]);

test('a journal as the registry writes it is accepted, so the refusals below mean something', t => {
  const f = setup(t);
  plant(f, revocation(f), noon + 1000);
  assert.equal(f.records.edit(...f.edit(1, 1, 'WITHDRAW', noon + 2000)), 2);
  assert.equal(read(f.file, 'SELECT COUNT(*) n FROM held_revocations')[0].n, 1);
  assert.equal(clock(f).seen, noon + 2000);
});

test('a set-aside revocation cannot carry a time before the clock or on another day', t => {
  for (const [what, observed] of [['one second before the clock', noon - 1000], ['on the previous day', noon - DAY],
    ['on the next day', noon + DAY]]) {
    const f = setup(t);
    const before = stored(f);
    plant(f, revocation(f), observed);
    // A write and a history read both have to set the entry aside first.
    assert.throws(() => f.records.edit(...f.edit(1, 1, 'WITHDRAW', noon + 2000)), /revocation time/, what);
    assert.throws(() => f.records.history(), /revocation time/, what);
    assert.equal(stored(f), before, what + ': something was stored');
  }
});

test('a set-aside cutoff cannot carry a time on the current day or earlier', t => {
  for (const [what, observed] of [['one second before the clock', noon - 1000], ['later the same day', noon + 1000],
    ['on the previous day', noon - DAY]]) {
    const f = setup(t);
    const before = stored(f);
    plant(f, CUTOFF, observed);
    assert.throws(() => f.records.edit(...f.edit(1, 1, 'WITHDRAW', noon + 2000)), /cutoff time/, what);
    assert.throws(() => f.records.closeDay(START + DAY), /cutoff time/, what);
    assert.equal(stored(f), before, what + ': something was stored');
  }
  // The time a real interrupted cutoff carries is taken over, and the day stays closed to earlier times.
  const f = setup(t);
  plant(f, CUTOFF, START + DAY + 20);
  assert.throws(() => f.records.edit(...f.edit(1, 1, 'WITHDRAW', noon + 2000)), /rollback/);
  assert.equal(clock(f).seen, START + DAY + 20);
});
