// Daily close uses the cutoff for issuer mandate checks. Synthetic data only.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {DAY, trust} = require('../reference/proofs.cjs');
const {registry} = require('../reference/registry.cjs');
const {fixture, START} = require('./support/fixtures.cjs');

function openWith(t, untilFor) {
  const f = fixture();
  t.after(f.cleanup);
  const roster = f.roster.map(entry => entry.role === 'issuer' && entry.id === f.issuers[0].id
    ? {...entry, until: untilFor}
    : entry);
  const authority = trust(roster);
  const path = join(f.dir, 'cutoff-registry.sqlite');
  const records = registry(path, authority, f.secret, START, f.witness(path));
  t.after(() => records.close());
  for (let i = 0; i < 6; i++) records.enroll(...f.credential(i, f.issuers[i]));
  records.edit(...f.edit(0, 0, 'OFF'));
  records.edit(...f.edit(1, 0, 'ON'));
  return {f, records};
}

test('a late close still counts an issuer whose mandate covered the cutoff', t => {
  const cutoff = START + DAY;
  const {records} = openWith(t, cutoff + 500);
  const row = records.closeDay(cutoff + 1000);
  assert.equal(row.eligible, 6);
  assert.equal(row.cast, 2);
  assert.equal(row.off, 1);
  assert.equal(row.largest, 1);
});

test('members stay out of the count after their issuer mandate has ended', t => {
  const cutoff = START + DAY;
  const {records} = openWith(t, cutoff);
  const first = records.closeDay(cutoff);
  assert.equal(first.eligible, 5);
  assert.equal(first.cast, 1);
  assert.equal(first.off, 0);
  assert.equal(first.largest, 1);
  const second = records.closeDay(cutoff + DAY);
  assert.equal(second.eligible, 5);
  assert.equal(second.day, first.day + 1);
});

test('a revoked issuer still stops the daily close', t => {
  const f = fixture();
  t.after(f.cleanup);
  for (let i = 0; i < 6; i++) f.records.enroll(...f.credential(i, f.issuers[i]));
  f.authority.revoke(f.issuers[0].id);
  assert.throws(() => f.records.closeDay(START + DAY), /untrusted role/);
  assert.equal(f.records.history().length, 0);
});
