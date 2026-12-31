// Single-site, synthetic entitlements only. The SQLite file contains private
// metadata. Never import real identities, keys or preferences.
'use strict';
const assert = require('node:assert/strict');
const {DAY, natural, token, digest, checkSignature, decodeHolder} = require('./proofs.cjs');
const {revocationsFromState, revocationsFromOpenDb} = require('./revocation-list.cjs');
const {openDatabase} = require('./database.cjs');

const issuedRegistries = new WeakSet();
const issuedIdentities = new WeakMap();
function issuedRegistry(value) {
  return issuedRegistries.has(value);
}
function issuedIdentity(value) {
  return issuedIdentities.get(value);
}
const {GENESIS, fingerprint} = require('./tally.cjs');

const {REVIEW} = require('../core/policy.cjs');
const {privateState} = require('./private-state.cjs');

const schema = `
  CREATE TABLE clock (id INTEGER PRIMARY KEY CHECK(id=1), seen INTEGER, day INTEGER, tip TEXT, keyId TEXT) STRICT;
  CREATE TABLE members (
    tag TEXT PRIMARY KEY, holder TEXT UNIQUE NOT NULL, issuer TEXT NOT NULL,
    serial INTEGER NOT NULL, validUntil INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0,
    revision INTEGER NOT NULL DEFAULT 0, sealed BLOB NOT NULL
  ) STRICT;
  CREATE TABLE totals (
    day INTEGER PRIMARY KEY, eligible INTEGER, cast INTEGER, off INTEGER, largest INTEGER,
    previous TEXT, tip TEXT UNIQUE
  ) STRICT;
  CREATE TABLE held_edits (
    target TEXT PRIMARY KEY, base TEXT NOT NULL, generation INTEGER NOT NULL,
    state TEXT NOT NULL, patch BLOB NOT NULL, scope TEXT NOT NULL, intent TEXT NOT NULL,
    openedDay INTEGER NOT NULL, resolvedDay INTEGER
  ) STRICT;
  CREATE INDEX outstanding ON held_edits(scope) WHERE resolvedDay IS NULL;
  CREATE TABLE key_revocations (
    id TEXT PRIMARY KEY, revokedAt INTEGER NOT NULL
  ) STRICT;
  CREATE TRIGGER fixed_update BEFORE UPDATE ON totals BEGIN SELECT RAISE(ABORT,'closed count'); END;
  CREATE TRIGGER fixed_delete BEFORE DELETE ON totals BEGIN SELECT RAISE(ABORT,'closed count'); END;
  CREATE TRIGGER key_revocation_update BEFORE UPDATE ON key_revocations BEGIN SELECT RAISE(ABORT,'fixed revocation'); END;
  CREATE TRIGGER key_revocation_delete BEFORE DELETE ON key_revocations BEGIN SELECT RAISE(ABORT,'fixed revocation'); END;
`;

// An unaccepted edit has no vote. Retain its sealed bytes without applying
// them. Every value here must be reconstructible after a second crash.
function holdEdit(db,prior,pending) {
  const [scope,intent] = pending.retry.split('.');
  assert(pending.observed === 0, 'unexpected edit time guard');
  db.prepare(`INSERT INTO held_edits(target,base,generation,state,patch,scope,intent,openedDay)
    VALUES(?,?,?,?,?,?,?,(SELECT day FROM clock WHERE id=1))`)
    .run(pending.next.tip,prior.tip,prior.generation,pending.state,pending.patch,scope,intent);
}

const stateQueries = [
  'SELECT * FROM clock ORDER BY id',
  'SELECT tag, holder, issuer, serial, validUntil, revoked, revision, hex(sealed) AS value FROM members ORDER BY tag',
  'SELECT * FROM totals ORDER BY day',
  'SELECT target,base,generation,state,hex(patch) AS bytes,scope,intent,openedDay,resolvedDay FROM held_edits ORDER BY target',
  'SELECT id, revokedAt FROM key_revocations ORDER BY id'
];

// Witness-checked read of roster key revocations. This does not open choices
// and does not take the registry storage key.
function loadKeyRevocations(path, witness) {
  const state = openDatabase(path, false, stateQueries, witness);
  try {
    return revocationsFromState(state);
  } finally { state.close(); }
}

function registry(path, trust, secret, createAt, witness) {
  const box = privateState(secret);
  const state = openDatabase(path, createAt !== undefined, stateQueries, witness, holdEdit);
  const {db} = state;
  const clock = () => db.prepare('SELECT * FROM clock WHERE id=1').get();
  const find = tag => db.prepare('SELECT * FROM members WHERE tag=?').get(tag);
  if (createAt !== undefined) state.initialize(() => {
    assert(natural(createAt), 'clock');
    db.exec(schema);
    db.prepare('INSERT INTO clock VALUES(1,?,?,?,?)').run(createAt, Math.floor(createAt / DAY), GENESIS, box.id);
  });

  if (clock()?.keyId !== box.id) {
    state.close();
    box.clear();
    throw new Error('wrong registry key');
  }
  db.function('readChoice', {directOnly:true}, (tag,holder,issuer,serial,validUntil,revoked,revision,sealed) =>
    box.open({tag,holder,issuer,serial,validUntil,revoked,revision,sealed}).choice);

  // Key revocations live in the same checkpointed pair as member records.
  // Load them only after the witness has confirmed this pair. Member-credential
  // tables from other work stay separate and are not created here.
  let busy = 0;
  function reloadKeys() {
    trust.remember(revocationsFromOpenDb(db));
  }
  function read(action) {
    busy++;
    try { return state.read(outstanding => { reloadKeys(); return action(outstanding); }); }
    finally { busy--; }
  }
  function write(action, guard) {
    busy++;
    try { return state.write(() => { reloadKeys(); return action(); }, guard); }
    finally { busy--; }
  }
  const identity = Object.freeze({stream: witness.stream, publicKey: witness.publicKey});
  const keys = Object.freeze({
    identity,
    load: reloadKeys,
    persist(id) {
      write(() => {
        assert(token(id), 'revocation');
        db.prepare('INSERT OR IGNORE INTO key_revocations(id, revokedAt) VALUES(?,?)')
          .run(id, clock().seen);
      });
    },
    guard() {
      if (!busy && !db.isTransaction) read(() => {});
    }
  });
  issuedRegistries.add(keys);
  issuedIdentities.set(keys, identity);
  try {
    trust.bind(keys);
  } catch (error) {
    state.close();
    box.clear();
    throw error;
  }

  function replace(row, patch, choice, lastEdit) {
    const next = {...row, ...patch, revision:row.revision + 1};
    const sealed = box.seal(next, choice, lastEdit);
    const result = db.prepare(`UPDATE members SET serial=?, validUntil=?, revoked=?, revision=?, sealed=?
      WHERE tag=? AND revision=?`).run(next.serial, next.validUntil, next.revoked, next.revision,
      sealed, row.tag, row.revision);
    assert.equal(result.changes, 1, 'stale revision');
    return next.revision;
  }

  function change(now, apply, retry) {
    return write(() => {
      const c = clock();
      assert(natural(now) && now >= c.seen, 'clock rollback');
      assert(Math.floor(now / DAY) === c.day, 'close the previous day first');
      const result = apply();
      db.prepare('UPDATE clock SET seen=?').run(now);
      return result;
    }, {retry});
  }

  // Independent issuers must supply the same synthetic tag for the same
  // entitlement. Real cross-issuer matching remains outside this implementation.
  function enroll(fields, issuer, holder, now) {
    return change(now, () => {
      const [tag, key, serial, issued, until] = fields;
      assert(fields.length === 5 && token(tag) && natural(serial) && natural(issued) &&
        natural(until) && issued <= now && now < until && until - issued <= REVIEW, 'credential');
      const source = trust.check('issuer', 'credential', fields, issuer, now);
      assert.equal(holder.id, tag);
      checkSignature(decodeHolder(key), 'accept', [source, ...fields], holder);
      const old = find(tag);
      if (!old) {
        assert.equal(serial, 1);
        const sealed = box.seal({tag, holder:key, issuer:source, serial, validUntil:until, revoked:0, revision:0});
        db.prepare('INSERT INTO members(tag, holder, issuer, serial, validUntil, sealed) VALUES(?,?,?,?,?,?)')
          .run(tag, key, source, serial, until, sealed);
        return 0;
      }
      assert(!old.revoked && old.issuer === source && old.holder === key &&
        serial === old.serial + 1 && until > old.validUntil, 'duplicate or invalid renewal');
      const {choice} = box.open(old);
      return replace(old, {serial, validUntil:until}, old.validUntil > now ? choice : null);
    });
  }

  function edit(fields, proof, now) {
    const scope = box.retryId('edit-scope',fields.slice(0,2));
    const intent = box.retryId('edit',fields.slice(0,3));
    return change(now, () => {
      const [tag, revision, action, from, until] = fields;
      assert(fields.length === 5 && token(tag) && natural(revision) && natural(from) &&
        natural(until) && from <= now && now < until && until - from <= 60000, 'edit window');
      assert(['ON','OFF','WITHDRAW'].includes(action) && proof.id === tag, 'action');
      const row = find(tag);
      assert(row && !row.revoked && row.validUntil > now, 'inactive credential');
      trust.active('issuer', row.issuer, now);
      checkSignature(decodeHolder(row.holder), 'edit', fields, proof);
      const id = digest(fields);
      if (box.open(row).lastEdit === id) return row.revision; // lost acknowledgement
      assert(revision === row.revision, 'stale revision');
      // Only this holder and revision are constrained. Check the request
      // signature first. No earlier result or membership record is changed.
      const conflict = db.prepare(`SELECT 1 FROM held_edits
        WHERE scope=? AND resolvedDay IS NULL AND intent<>? LIMIT 1`).get(scope,intent);
      // A verified withdrawal always takes precedence over an unaccepted
      // choice at this revision. A conflicting ON/OFF cannot do the reverse.
      assert(!conflict || action === 'WITHDRAW','pending consent requires signed retry');
      db.prepare(`UPDATE held_edits SET resolvedDay=(SELECT day FROM clock WHERE id=1)
        WHERE scope=? AND resolvedDay IS NULL`).run(scope);
      const choice = action === 'WITHDRAW' ? null : action;
      return replace(row, {}, choice, id);
    }, scope+'.'+intent);
  }

  // Holder-only local lookup for a specific starting revision. A status
  // request cannot authorize an edit. No choice or private identifier leaves.
  function withdrawalStatus(fields,proof,now) {
    return read(outstanding => {
      const [tag, revision, from, until] = fields;
      assert(fields.length === 4 && token(tag) && natural(revision) && natural(from) &&
        natural(until) && natural(now) && from <= now && now < until &&
        until-from <= 60000 && now >= clock().seen, 'status window');
      const row = find(tag);
      assert(row && proof.id === tag && !row.revoked && row.validUntil > now, 'inactive credential');
      trust.active('issuer',row.issuer,now);
      checkSignature(decodeHolder(row.holder),'withdrawal-status',fields,proof);
      const {choice,lastEdit} = box.open(row);
      // Enrollment and renewal use a zero digest. An unset value on its own
      // is never evidence that a withdrawal succeeded.
      if (row.revision === revision+1 && choice === null && lastEdit !== '0'.repeat(64)) return 'accepted';
      if (row.revision !== revision) return 'unknown';
      const scope = box.retryId('edit-scope',[tag,revision]);
      const intent = box.retryId('edit',[tag,revision,'WITHDRAW']);
      const held = db.prepare(`SELECT 1 FROM held_edits
        WHERE scope=? AND intent=? AND resolvedDay IS NULL LIMIT 1`).get(scope,intent);
      return (outstanding === scope+'.'+intent || held) ? 'pending' : 'unknown';
    });
  }

  function revoke(fields, proof, now) {
    return change(now, () => {
      const [tag, serial] = fields;
      assert(fields.length === 2 && token(tag) && natural(serial), 'revocation');
      const issuer = trust.check('issuer', 'revoke', fields, proof, now);
      const row = find(tag);
      assert(row && !row.revoked && row.issuer === issuer && row.serial === serial, 'unknown or stale credential');
      box.open(row);
      replace(row, {revoked:1}, null);
    }, box.retryId('revoke',fields));
  }

  function closeDay(now) {
    return write(() => {
      const c = clock();
      const day = c.day + 1;
      assert(natural(now) && now >= c.seen && Math.floor(now / DAY) === day, 'cutoff');
      const cutoff = day * DAY;
      // Issuer mandate and key activity are judged at the day's cutoff, not at
      // the later wall clock. Members are never dropped from the eligible count.
      // A revoked key still stops the close. An ended mandate with members who
      // still hold valid credentials leaves eligibility uncertain, so the day
      // is not published.
      // Issue #4 tracks withholding this day when eligibility is uncertain.
      const requireIssuer = issuer => { trust.active('issuer', issuer, cutoff); };
      // Compare SQL aggregates with a separate row scan of the same transaction.
      const sql = db.prepare(`WITH current AS (
        SELECT issuer, readChoice(tag,holder,issuer,serial,validUntil,revoked,revision,sealed) AS choice
        FROM members WHERE revoked=0 AND validUntil>?
      ), groups AS (
        SELECT issuer, COUNT(*) n, COUNT(choice) votes, SUM(CASE WHEN choice='OFF' THEN 1 ELSE 0 END) pauses
        FROM current GROUP BY issuer)
        SELECT COALESCE(SUM(n),0) eligible, COALESCE(SUM(votes),0) cast,
        COALESCE(SUM(pauses),0) off, COALESCE(MAX(n),0) largest FROM groups`).get(cutoff);
      const seen = new Map();
      const tally = {eligible: 0, cast: 0, off: 0, largest: 0};
      for (const row of db.prepare('SELECT * FROM members').iterate()) {
        const {choice} = box.open(row);
        if (row.revoked || row.validUntil <= cutoff) continue;
        requireIssuer(row.issuer);
        const n = (seen.get(row.issuer) ?? 0) + 1;
        seen.set(row.issuer, n);
        tally.largest = Math.max(tally.largest, n);
        tally.eligible++;
        if (choice !== null) tally.cast++;
        if (choice === 'OFF') tally.off++;
      }
      assert.deepEqual(tally, {...sql}, 'counter disagreement');
      const row = {day, ...tally, previous: c.tip};
      row.tip = fingerprint(row);
      db.prepare('INSERT INTO totals VALUES(?,?,?,?,?,?,?)')
        .run(day, row.eligible, row.cast, row.off, row.largest, row.previous, row.tip);
      db.prepare('UPDATE clock SET seen=?, day=?, tip=?').run(now, day, row.tip);
      return row;
    });
  }

  return {enroll, edit, withdrawalStatus, revoke, closeDay,
    history: () => read(() => db.prepare('SELECT * FROM totals ORDER BY day').all().map(r => ({...r}))),
    close() { trust.unbind(keys); state.close(); box.clear(); }};
}
module.exports = {registry, loadKeyRevocations, issuedRegistry, issuedIdentity};
