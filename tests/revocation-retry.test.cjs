// Two things a reviewer asked of the interrupted-revocation work. One quiet
// write before midnight retries every held revocation, not only the first.
// And the figures kept for a withheld day are counted twice, like a published
// count. Synthetic data only.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {fixture, START} = require('./support/fixtures.cjs');
const {registry} = require('../reference/registry.cjs');
const {DAY, signAs, trust} = require('../reference/proofs.cjs');

// A registry whose next request to the witness can be made to get no reply.
function open(t) {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  f.records.closeDay(START + DAY);
  const cfg = f.witness(f.file);
  let lose = false;
  const r = registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, {...cfg, exchange(request) {
    if (request.next !== null && lose) { lose = false; throw new Error('no reply'); }
    return cfg.exchange(request);
  }});
  t.after(() => r.close());
  const rows = (sql, ...args) => {
    const db = new DatabaseSync(f.file, {readOnly: true});
    try { return db.prepare(sql).all(...args); } finally { db.close(); }
  };
  const revoke = (i, now) => r.revoke([f.holders[i].id, 1], signAs(f.issuers[i % f.issuers.length], 'revoke', [f.holders[i].id, 1]), now);
  // The revocation gets no reply, and the next read sets it aside.
  const interrupt = (i, now) => {
    lose = true;
    assert.throws(() => revoke(i, now), /no reply/);
    r.history();
  };
  const held = () => rows('SELECT COUNT(*) n FROM held_revocations WHERE resolvedDay IS NULL')[0].n;
  return {f, r, rows, revoke, interrupt, held};
}

test('one quiet write before midnight retries every held revocation, and the day is published as if nothing was lost', t => {
  const now = START + DAY + 1000;
  // Control: both revocations arrive.
  const control = open(t);
  control.revoke(30, now);
  control.revoke(31, now + 1000);
  control.r.edit(...control.f.edit(40, 0, 'ON', now + 5000));
  const expected = control.r.closeDay(START + 2 * DAY);
  assert.equal(expected.eligible, 98);
  // Both revocations get no reply and are set aside.
  const trial = open(t);
  trial.interrupt(30, now);
  trial.interrupt(31, now + 1000);
  assert.equal(trial.held(), 2);
  trial.r.edit(...trial.f.edit(40, 0, 'ON', now + 5000));
  assert.equal(trial.held(), 0, 'one write retried both');
  for (const i of [30, 31])
    assert.equal(trial.rows('SELECT revoked FROM members WHERE tag=?', trial.f.holders[i].id)[0].revoked, 1);
  assert.deepEqual(trial.r.closeDay(START + 2 * DAY), expected);
  assert.deepEqual(trial.r.history(), control.r.history());
});

test('a retry that cannot be verified does not stop the others', t => {
  const now = START + DAY + 1000;
  const trial = open(t);
  trial.interrupt(30, now);
  trial.interrupt(31, now + 1000);
  // The first member's issuer is no longer trusted when the quiet write comes.
  trial.f.authority.revoke(trial.f.issuers[30 % trial.f.issuers.length].id);
  trial.r.edit(...trial.f.edit(41, 0, 'ON', now + 5000));
  assert.equal(trial.held(), 1, 'the other revocation went through');
  assert.equal(trial.rows('SELECT revoked FROM members WHERE tag=?', trial.f.holders[31].id)[0].revoked, 1);
  assert.equal(trial.rows('SELECT revoked FROM members WHERE tag=?', trial.f.holders[30].id)[0].revoked, 0);
});

test('the figures kept for a withheld day leave out exactly the members in doubt, and are counted twice', t => {
  const trial = open(t);
  trial.interrupt(30, START + DAY + 1000);
  // No write follows before midnight, so the day is withheld.
  assert.throws(() => trial.r.closeDay(START + 2 * DAY), {code: 'ERR_CUTOFF_WITHHELD'});
  const [kept] = trial.rows('SELECT known, uncertain FROM withheld_days');
  const {issuers, ...known} = JSON.parse(kept.known);
  // 100 fictional members, 20 choices of which 11 OFF. Member 30 made no choice and is in doubt.
  assert.deepEqual(known, {eligible: 99, cast: 20, off: 11, largest: 17});
  assert.equal(issuers.reduce((sum, [, n]) => sum + n, 0), 99);
  assert.equal(JSON.parse(kept.uncertain).length, 1);
  assert.equal(trial.rows('SELECT COUNT(*) n FROM totals')[0].n, 1, 'nothing was published for the withheld day');
});

test('held revocations that cannot be verified never crowd out the ones behind them', t => {
  // More than 32 revocations by three issuers get no reply, then one by a
  // fourth issuer. The three are no longer trusted when the quiet write comes.
  const now = START + DAY + 1000;
  const trial = open(t);
  const issuers = trial.f.issuers.length;
  const blocked = Array.from({length: trial.f.holders.length}, (_, i) => i).filter(i => i % issuers < 3 && i >= 24);
  assert(blocked.length > 32, 'the case needs more held requests than one write completes');
  blocked.forEach((i, k) => trial.interrupt(i, now + k));
  trial.interrupt(33, now + 500);
  assert.equal(trial.held(), blocked.length + 1);
  for (const k of [0, 1, 2]) trial.f.authority.revoke(trial.f.issuers[k].id);
  trial.r.edit(...trial.f.edit(41, 0, 'ON', now + 5000));
  assert.equal(trial.rows('SELECT revoked FROM members WHERE tag=?', trial.f.holders[33].id)[0].revoked, 1,
    'the revocation behind the ones that cannot be verified went through');
  assert.equal(trial.held(), blocked.length);
});
