'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {copyFileSync} = require('node:fs');
const {join} = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {DAY, signAs, trust} = require('../reference/proofs.cjs');
const {registry} = require('../reference/registry.cjs');
const {provider} = require('../reference/provider.cjs');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');

function copyPair(from, to) {
  for (const suffix of ['', '.checkpoint.sqlite']) copyFileSync(from + suffix, to + suffix);
}

function restart(f) {
  f.records.close();
  const authority = trust(f.roster);
  const records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  return {authority, records};
}

test('a restarted registry still refuses a revoked issuer key', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.records.enroll(...f.credential(0));
  f.authority.revoke(f.issuers[0].id);
  const {authority, records} = restart(f);
  t.after(() => records.close());
  assert.throws(() => authority.active('issuer', f.issuers[0].id, START), /untrusted role/);
  assert.throws(() => records.edit(...f.edit(0, 0, 'ON')), /untrusted role/);
  records.enroll(...f.credential(1));
  assert.equal(records.edit(...f.edit(1, 0, 'OFF')), 1);
});

test('a restarted registry still refuses a revoked council key', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  const anchor = checkpoint(f.records.closeDay(START + DAY));
  f.records.closeDay(START + 2 * DAY);
  f.authority.revoke('council0');
  const {authority, records} = restart(f);
  t.after(() => records.close());
  const path = join(f.dir, 'provider.sqlite');
  const gate = provider(path, f.scope(), authority, anchor, f.witness(path));
  t.after(() => gate.close());
  const now = START + 2 * DAY;
  const packet = f.packet(0, now, records.history());
  assert.throws(() => authority.active('council', 'council0', now), /untrusted role/);
  assert.equal(gate.check(now, packet).allowed, false);
});

test('restoring a backup taken before a key revocation is rejected', t => {
  const f = fixture();
  t.after(f.cleanup);
  const path = join(f.dir, 'restore.sqlite');
  const open = (authority, at) => registry(path, authority, f.secret, at, f.witness(path));
  let authority = trust(f.roster);
  let records = open(authority, START);
  records.enroll(...f.credential(0));
  records.close();
  copyPair(path, path + '.before');
  records = open(authority);
  records.edit(...f.edit(0, 0, 'ON'));
  authority.revoke(f.issuers[0].id);
  records.close();
  copyPair(path, path + '.current');
  copyPair(path + '.before', path);
  authority = trust(f.roster);
  records = open(authority);
  try {
    assert.throws(() => records.history(), /witness mismatch|checkpoint/);
    assert.throws(() => authority.active('issuer', f.issuers[0].id, START), /witness mismatch|checkpoint/);
    assert.throws(() => records.closeDay(START + DAY), /witness mismatch|checkpoint/);
  } finally { records.close(); }
  copyPair(path + '.current', path);
  authority = trust(f.roster);
  records = open(authority);
  try {
    assert.throws(() => authority.active('issuer', f.issuers[0].id, START), /untrusted role/);
    assert.equal(records.history().length, 0);
  } finally { records.close(); }
});

test('a key revocation on the same day as a close stays in force', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  f.authority.revoke('council1');
  const closed = f.records.closeDay(START + DAY);
  assert.equal(closed.eligible, 100);
  f.authority.revoke(f.issuers[0].id);
  assert.throws(() => f.records.closeDay(START + 2 * DAY), /untrusted role/);
  const {authority, records} = restart(f);
  t.after(() => records.close());
  assert.throws(() => authority.active('council', 'council1', START + DAY), /untrusted role/);
  assert.throws(() => authority.active('issuer', f.issuers[0].id, START + DAY), /untrusted role/);
  assert.equal(records.history().length, 1);
  assert.throws(() => records.closeDay(START + 2 * DAY), /untrusted role/);
});

test('credentials signed before a key revocation stay refused after restart', t => {
  const f = fixture();
  t.after(f.cleanup);
  const credential = f.credential(0);
  f.records.enroll(...credential);
  const [fields, issuerProof] = credential;
  f.authority.revoke(f.issuers[0].id);
  const {authority, records} = restart(f);
  t.after(() => records.close());
  assert.throws(() => authority.check('issuer', 'credential', fields, issuerProof, START), /untrusted role/);
  assert.throws(() => records.enroll(...f.credential(0, f.issuers[0], 2)), /untrusted role/);
  assert.throws(() => records.edit(...f.edit(0, 0, 'OFF')), /untrusted role/);
  const db = new DatabaseSync(f.file);
  try {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM members').get().n, 1);
  } finally { db.close(); }
});

test('key revocation storage stays compatible with separate member-credential tables', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.records.enroll(...f.credential(0));
  const db = new DatabaseSync(f.file);
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS held_revocations (
        target TEXT PRIMARY KEY, base TEXT NOT NULL, generation INTEGER NOT NULL,
        state TEXT NOT NULL, patch BLOB NOT NULL, scope TEXT NOT NULL, observed INTEGER NOT NULL,
        openedDay INTEGER NOT NULL, resolvedDay INTEGER
      ) STRICT;
      CREATE TABLE IF NOT EXISTS revocation_proofs (
        target TEXT PRIMARY KEY, tag TEXT NOT NULL, revision INTEGER NOT NULL, signature TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS withheld_days (
        day INTEGER PRIMARY KEY, known TEXT NOT NULL, uncertain TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS missed_cutoffs (
        firstDay INTEGER PRIMARY KEY, lastDay INTEGER NOT NULL, observed INTEGER NOT NULL,
        CHECK(lastDay >= firstDay)
      ) STRICT;
    `);
    const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row => row.name);
    for (const name of ['held_revocations', 'revocation_proofs', 'withheld_days', 'missed_cutoffs', 'key_revocations']) {
      assert.equal(names.includes(name), true, name);
    }
  } finally { db.close(); }
  const fields = ['holder0', 1];
  f.records.revoke(fields, signAs(f.issuers[0], 'revoke', fields), START);
  f.authority.revoke('auditor0');
  f.authority.revoke(f.providers[0].id);
  const {authority, records} = restart(f);
  t.after(() => records.close());
  assert.throws(() => authority.active('auditor', 'auditor0', START), /untrusted role/);
  assert.throws(() => authority.active('provider', f.providers[0].id, START), /untrusted role/);
  assert.throws(() => records.edit(...f.edit(0, 0, 'ON')), /inactive credential/);
});
