'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {copyFileSync} = require('node:fs');
const {join} = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {DAY, signAs, trust} = require('../reference/proofs.cjs');
const {registry, loadKeyRevocations} = require('../reference/registry.cjs');
const {provider} = require('../reference/provider.cjs');
const {auditDay} = require('../reference/coverage.cjs');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');

function copyPair(from, to) {
  for (const suffix of ['', '.checkpoint.sqlite']) copyFileSync(from + suffix, to + suffix);
}

function pinned(f, path = f.file) {
  return trust(f.roster, f.witnessConfig(path));
}

function restart(f) {
  f.records.close();
  const authority = pinned(f);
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
  let authority = pinned(f, path);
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
  authority = pinned(f, path);
  records = open(authority);
  try {
    assert.throws(() => records.history(), /witness mismatch/);
    assert.throws(() => authority.active('issuer', f.issuers[0].id, START), /witness mismatch/);
    assert.throws(() => records.closeDay(START + DAY), /witness mismatch/);
  } finally { records.close(); }
  copyPair(path + '.current', path);
  authority = pinned(f, path);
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

test('role checks and revoke refuse until a registry has loaded revocations', t => {
  const f = fixture();
  t.after(f.cleanup);
  const authority = pinned(f);
  assert.throws(() => authority.active('issuer', f.issuers[0].id, START), /revocations unloaded/);
  assert.throws(() => authority.check('issuer', 'credential', f.credential(0)[0], f.credential(0)[1], START), /revocations unloaded/);
  assert.throws(() => authority.quorum('check', [12], f.council.slice(0, 8).map(seat => signAs(seat, 'check', [12])), START), /revocations unloaded/);
  assert.throws(() => authority.revoke(f.issuers[0].id), /no registry/);
  const listed = pinned(f);
  assert.throws(() => listed.remember([]), /revocations unloaded/);
  assert.throws(() => listed.active('issuer', f.issuers[0].id, START), /revocations unloaded/);
  f.populate();
  const anchor = checkpoint(f.records.closeDay(START + DAY));
  f.records.closeDay(START + 2 * DAY);
  const path = join(f.dir, 'unloaded-provider.sqlite');
  const gate = provider(path, f.scope(), authority, anchor, f.witness(path));
  t.after(() => gate.close());
  const now = START + 2 * DAY;
  assert.equal(gate.check(now, f.packet(0, now)).allowed, false);
  const report = f.report(Math.floor(START / DAY));
  assert.throws(() => auditDay(report, f.certify(report), ['north', 'south'], authority, Math.floor(START / DAY)), /revocations unloaded/);
});

test('a failed save keeps the key refused and a reload does not clear it', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.records.enroll(...f.credential(0));
  f.authority.revoke(f.issuers[0].id);
  assert.throws(() => f.authority.remember([]), /revocations unloaded/);
  assert.throws(() => f.authority.active('issuer', f.issuers[0].id, START), /untrusted role/);
  const db = new DatabaseSync(f.file);
  try { db.exec('DROP TABLE key_revocations'); }
  finally { db.close(); }
  assert.throws(() => f.authority.revoke(f.issuers[1].id));
  assert.throws(() => f.authority.active('issuer', f.issuers[1].id, START));
  assert.throws(() => f.records.edit(...f.edit(0, 0, 'ON')));
});

test('closing a registry keeps previously revoked keys refused', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.authority.revoke(f.issuers[0].id);
  f.records.close();
  assert.throws(() => f.authority.active('issuer', f.issuers[0].id, START), /untrusted role/);
  assert.throws(() => f.authority.revoke(f.issuers[1].id), /no registry/);
  assert.equal(f.authority.active('issuer', f.issuers[1].id, START), f.issuers[1].publicKey);
});

test('one trust object accepts only one open registry', t => {
  const f = fixture();
  t.after(f.cleanup);
  assert.throws(() => registry(f.file, f.authority, f.secret, undefined, f.witness(f.file)), /already attached/);
  const other = pinned(f);
  const records = registry(f.file, other, f.secret, undefined, f.witness(f.file));
  t.after(() => records.close());
  assert.equal(records.history().length, 0);
});

test('a restarted audit and provider still refuse revoked auditor and provider keys', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  const anchor = checkpoint(f.records.closeDay(START + DAY));
  f.records.closeDay(START + 2 * DAY);
  f.authority.revoke('auditor0');
  f.authority.revoke(f.providers[0].id);
  const {authority, records} = restart(f);
  t.after(() => records.close());
  const day = Math.floor(START / DAY);
  const report = f.report(day);
  assert.throws(() => auditDay(report, f.certify(report), ['north', 'south'], authority, day), /untrusted role|role/);
  const path = join(f.dir, 'provider-restart.sqlite');
  const gate = provider(path, f.scope(), authority, anchor, f.witness(path));
  t.after(() => gate.close());
  const now = START + 2 * DAY;
  assert.equal(gate.check(now, f.packet(0, now, records.history())).allowed, false);
});

test('restoring a backup taken before a council key revocation is rejected', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  const anchor = checkpoint(f.records.closeDay(START + DAY));
  f.records.closeDay(START + 2 * DAY);
  const history = f.records.history();
  const packet = f.packet(0, START + 2 * DAY, history);
  f.records.close();
  copyPair(f.file, f.file + '.before');
  let authority = pinned(f);
  let records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  authority.revoke('council0');
  records.close();
  copyPair(f.file, f.file + '.current');
  copyPair(f.file + '.before', f.file);
  authority = pinned(f);
  records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  const gatePath = join(f.dir, 'council-gate.sqlite');
  const now = START + 2 * DAY;
  try {
    assert.throws(() => records.history(), /witness mismatch/);
    const gate = provider(gatePath, f.scope(), authority, anchor, f.witness(gatePath));
    try {
      assert.throws(() => gate.check(now, packet), /witness mismatch/);
    } finally { gate.close(); }
  } finally { records.close(); }
  copyPair(f.file + '.current', f.file);
  authority = pinned(f);
  records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  try {
    const gate = provider(gatePath, f.scope(), authority, undefined, f.witness(gatePath));
    try {
      assert.equal(gate.check(now, f.packet(0, now, records.history())).allowed, false);
    } finally { gate.close(); }
  } finally { records.close(); }
});

test('an unverified registry pair does not load revocations into trust', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.records.enroll(...f.credential(0));
  f.records.close();
  copyPair(f.file, f.file + '.before');
  let authority = pinned(f);
  let records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  authority.revoke(f.issuers[0].id);
  records.close();
  copyPair(f.file + '.before', f.file);
  authority = pinned(f);
  records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  try {
    assert.throws(() => authority.active('issuer', f.issuers[1].id, START), /witness mismatch/);
    assert.throws(() => records.history(), /witness mismatch/);
  } finally { records.close(); }
  assert.throws(() => authority.active('issuer', f.issuers[1].id, START), /revocations unloaded/);
});

test('opening and closing an unverified backup leaves trust unloaded', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.records.enroll(...f.credential(0));
  f.records.close();
  copyPair(f.file, f.file + '.before');
  let authority = pinned(f);
  let records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  authority.revoke(f.issuers[0].id);
  records.close();
  copyPair(f.file + '.before', f.file);
  const stale = pinned(f);
  const opened = registry(f.file, stale, f.secret, undefined, f.witness(f.file));
  try {
    assert.throws(() => stale.active('issuer', f.issuers[1].id, START), /witness mismatch/);
    assert.throws(() => opened.history(), /witness mismatch/);
  } finally { opened.close(); }
  assert.throws(() => stale.active('issuer', f.issuers[0].id, START), /revocations unloaded/);
});

test('a hand-made empty revocation list does not load trust', t => {
  const f = fixture();
  t.after(f.cleanup);
  const proofs = require('../reference/proofs.cjs');
  const registryModule = require('../reference/registry.cjs');
  assert.equal(proofs.checkedRevocations, undefined);
  assert.equal(proofs.issueRevocations, undefined);
  const lists = require('../reference/revocation-list.cjs');
  assert.equal(lists.issueRevocations, undefined);
  const authority = pinned(f);
  const standInDb = {prepare() { return {all() { return []; }}; }};
  const standIn = {db: standInDb, read(action) { return action(); }};
  for (const helper of Object.values(lists)) {
    if (typeof helper !== 'function') continue;
    for (const handle of [standIn, standInDb]) {
      if (helper === lists.issuedRevocations) assert.equal(helper(handle), false);
      else assert.throws(() => helper(handle), /revocations unloaded/);
    }
  }
  for (const helper of Object.values(proofs)) {
    if (typeof helper !== 'function') continue;
    let made;
    try { made = helper([]); } catch { continue; }
    if (made && (Array.isArray(made) || typeof made === 'object'))
      assert.throws(() => authority.remember(made), /revocations unloaded/);
  }
  assert.throws(() => authority.remember([]), /revocations unloaded/);
  assert.throws(() => authority.remember(Object.freeze([])), /revocations unloaded/);
  const loaded = loadKeyRevocations(f.file, f.witness(f.file));
  assert.throws(() => authority.remember([...loaded]), /revocations unloaded/);
  assert.throws(() => authority.remember({mark: loaded.mark, ids: [...loaded]}), /revocations unloaded/);
  assert.equal(registryModule.issueRevocations, undefined);
  assert.equal(proofs.issuedRevocations, undefined);
  for (const helper of Object.values(registryModule)) {
    if (typeof helper !== 'function' || helper === loadKeyRevocations) continue;
    let made;
    try { made = helper([]); } catch { continue; }
    if (made && (Array.isArray(made) || typeof made === 'object'))
      assert.throws(() => authority.remember(made), /revocations unloaded/);
  }
  assert.throws(() => authority.active('council', 'council0', START), /revocations unloaded/);
  f.populate();
  const anchor = checkpoint(f.records.closeDay(START + DAY));
  f.records.closeDay(START + 2 * DAY);
  const path = join(f.dir, 'handmade-provider.sqlite');
  const gate = provider(path, f.scope(), authority, anchor, f.witness(path));
  t.after(() => gate.close());
  assert.equal(gate.check(START + 2 * DAY, f.packet(0, START + 2 * DAY)).allowed, false);
});

test('a provider check loads key revocations without the registry storage key', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.authority.revoke('council0');
  const ids = loadKeyRevocations(f.file, f.witness(f.file));
  assert.deepEqual([...ids], ['council0']);
  const authority = pinned(f);
  authority.remember(ids);
  assert.throws(() => authority.active('council', 'council0', START), /untrusted role/);
  assert.throws(() => f.authority.revoke('not-a-seat'), /unknown seat/);
});

test('revocation lists are built only from the confirmed connection', t => {
  const f = fixture();
  t.after(f.cleanup);
  const other = fixture();
  t.after(other.cleanup);
  f.records.close();
  other.records.close();
  const {openDatabase} = require('../reference/database.cjs');
  const lists = require('../reference/revocation-list.cjs');
  const queries = [
    'SELECT * FROM clock ORDER BY id',
    'SELECT tag, holder, issuer, serial, validUntil, revoked, revision, hex(sealed) AS value FROM members ORDER BY tag',
    'SELECT * FROM totals ORDER BY day',
    'SELECT target,base,generation,state,hex(patch) AS bytes,scope,intent,openedDay,resolvedDay FROM held_edits ORDER BY target',
    'SELECT id, revokedAt FROM key_revocations ORDER BY id'
  ];
  const state = openDatabase(f.file, false, queries, f.witness(f.file));
  const switched = openDatabase(other.file, false, queries, other.witness(other.file));
  t.after(() => { state.close(); switched.close(); });
  state.read(() => {});
  switched.read(() => {});
  let reads = 0;
  const handle = {
    read: action => state.read(action),
    get db() {
      reads += 1;
      return reads === 1 ? state.db : switched.db;
    }
  };
  assert.throws(() => lists.revocationsFromState(handle), /revocations unloaded/);
});

test('revocation lists stay tied to the opened connection', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.records.close();
  const {openDatabase} = require('../reference/database.cjs');
  const lists = require('../reference/revocation-list.cjs');
  const queries = [
    'SELECT * FROM clock ORDER BY id',
    'SELECT tag, holder, issuer, serial, validUntil, revoked, revision, hex(sealed) AS value FROM members ORDER BY tag',
    'SELECT * FROM totals ORDER BY day',
    'SELECT target,base,generation,state,hex(patch) AS bytes,scope,intent,openedDay,resolvedDay FROM held_edits ORDER BY target',
    'SELECT id, revokedAt FROM key_revocations ORDER BY id'
  ];
  const state = openDatabase(f.file, false, queries, f.witness(f.file));
  t.after(() => state.close());
  state.read(() => {});
  const db = state.db;
  db.prepare = () => ({all() { return []; }});
  assert.throws(() => lists.revocationsFromOpenDb(db), /revocations unloaded/);
});

test('a list from another registry is refused', t => {
  const f = fixture();
  t.after(f.cleanup);
  const other = fixture();
  t.after(other.cleanup);
  const list = loadKeyRevocations(other.file, other.witness(other.file));
  assert.throws(() => f.authority.remember(list), /revocations unloaded/);
  assert.equal(f.authority.active('issuer', f.issuers[0].id, START), f.issuers[0].publicKey);
});

test('a provider gate refuses a list from another registry', t => {
  const f = fixture();
  t.after(f.cleanup);
  const other = fixture();
  t.after(other.cleanup);
  f.populate();
  const anchor = checkpoint(f.records.closeDay(START + DAY));
  f.records.closeDay(START + 2 * DAY);
  const authority = pinned(f);
  const foreign = loadKeyRevocations(other.file, other.witness(other.file));
  assert.throws(() => authority.remember(foreign), /revocations unloaded/);
  assert.throws(() => authority.active('council', 'council0', START), /revocations unloaded/);
  authority.remember(loadKeyRevocations(f.file, f.witness(f.file)));
  const path = join(f.dir, 'pinned-provider.sqlite');
  const gate = provider(path, f.scope(), authority, anchor, f.witness(path));
  t.after(() => gate.close());
  assert.equal(gate.check(START + 2 * DAY, f.packet(0, START + 2 * DAY)).allowed, true);
});

test('a list from another registry is refused before a registry attaches', t => {
  const f = fixture();
  t.after(f.cleanup);
  const other = fixture();
  t.after(other.cleanup);
  f.records.close();
  const authority = pinned(f);
  const foreign = loadKeyRevocations(other.file, other.witness(other.file));
  assert.throws(() => authority.remember(foreign), /revocations unloaded/);
  const records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  t.after(() => records.close());
  assert.equal(authority.active('issuer', f.issuers[0].id, START), f.issuers[0].publicKey);
});

test('bind refuses a stand-in that carries the pinned identity', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.records.close();
  const authority = pinned(f);
  const standIn = {
    identity: f.witnessConfig(f.file),
    load() {},
    persist() {},
    guard() {}
  };
  assert.throws(() => authority.bind(standIn), /revocations unloaded/);
  const records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  t.after(() => records.close());
  assert.equal(authority.active('issuer', f.issuers[0].id, START), f.issuers[0].publicKey);
});

test('bind refuses a genuine registry with a different identity', t => {
  const f = fixture();
  t.after(f.cleanup);
  const other = fixture();
  t.after(other.cleanup);
  f.records.close();
  other.records.close();
  const authority = pinned(f);
  assert.throws(() => registry(other.file, authority, other.secret, undefined, other.witness(other.file)),
    /revocations unloaded/);
  const records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  t.after(() => records.close());
  assert.equal(authority.active('issuer', f.issuers[0].id, START), f.issuers[0].publicKey);
});

test('changing a registry identity after creation has no effect', t => {
  const f = fixture();
  t.after(f.cleanup);
  const other = fixture();
  t.after(other.cleanup);
  f.records.close();
  const authority = pinned(f);
  let attached;
  const bind = authority.bind.bind(authority);
  authority.bind = next => {
    attached = next;
    return bind(next);
  };
  const records = registry(f.file, authority, f.secret, undefined, f.witness(f.file));
  records.close();
  const original = attached.identity;
  try { attached.identity = other.witnessConfig(other.file); } catch {}
  assert.equal(attached.identity, original);
  authority.bind(attached);
  authority.remember(loadKeyRevocations(f.file, f.witness(f.file)));
  const foreign = trust(f.roster, other.witnessConfig(other.file));
  assert.throws(() => foreign.bind(attached), /revocations unloaded/);
});

test('a restart after reopen still refuses a key revoked before the close', t => {
  const f = fixture();
  t.after(f.cleanup);
  f.records.enroll(...f.credential(0));
  f.authority.revoke(f.issuers[0].id);
  const {authority, records} = restart(f);
  t.after(() => records.close());
  assert.throws(() => records.edit(...f.edit(0, 0, 'OFF')), /untrusted role/);
  assert.throws(() => authority.active('issuer', f.issuers[0].id, START), /untrusted role/);
});
