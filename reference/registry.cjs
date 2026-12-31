// Single-site, synthetic entitlements only. The SQLite file contains private
// metadata. Never import real identities, keys or preferences.
'use strict';
const assert = require('node:assert/strict');
const {DAY, natural, token, digest, checkSignature, decodeHolder} = require('./proofs.cjs');
const {revocationsFromState, revocationsFromOpenDb} = require('./revocation-list.cjs');
const {openDatabase} = require('./database.cjs');
const {isRevocation, CUTOFF} = require('./redo.cjs');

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

// Private evidence only. No public fingerprint or lease can use these rows.
const reviewSchema = `
  CREATE TABLE IF NOT EXISTS held_revocations (
    target TEXT PRIMARY KEY, base TEXT NOT NULL, generation INTEGER NOT NULL,
    state TEXT NOT NULL, patch BLOB NOT NULL, scope TEXT NOT NULL, observed INTEGER NOT NULL,
    openedDay INTEGER NOT NULL, resolvedDay INTEGER
  ) STRICT;
  CREATE INDEX IF NOT EXISTS pending_revocations ON held_revocations(scope) WHERE resolvedDay IS NULL;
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
`;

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

// Held revocations completed in one write. The limit keeps the write's patch far
// below the journal's size limit, so a member's own request cannot fail on it.
const RETRIES = 32;

const stateQueries = [
  'SELECT * FROM clock ORDER BY id',
  'SELECT tag, holder, issuer, serial, validUntil, revoked, revision, hex(sealed) AS value FROM members ORDER BY tag',
  'SELECT * FROM totals ORDER BY day',
  'SELECT target,base,generation,state,hex(patch) AS bytes,scope,intent,openedDay,resolvedDay FROM held_edits ORDER BY target',
  'SELECT id, revokedAt FROM key_revocations ORDER BY id'
];

const reviewQueries = [
  'SELECT target,base,generation,state,hex(patch) AS bytes,scope,observed,openedDay,resolvedDay FROM held_revocations ORDER BY target',
  'SELECT * FROM withheld_days ORDER BY day',
  'SELECT * FROM missed_cutoffs ORDER BY firstDay',
  'SELECT * FROM revocation_proofs ORDER BY target'
];

// Key-only reads can precede the first full registry open after an upgrade.
// Check inside the snapshot and never create tables from this read path.
// A partial schema or missing evidence must still fail verification.
function reviewState(db) {
  const found = db.prepare(`SELECT 1 FROM sqlite_schema WHERE name IN
    ('held_revocations','withheld_days','missed_cutoffs','revocation_proofs') LIMIT 1`).get();
  return found ? reviewQueries : [];
}

// Witness-checked read of roster key revocations. This does not open choices
// and does not take the registry storage key.
function loadKeyRevocations(path, witness) {
  const state = openDatabase(path, false, stateQueries, witness, undefined, reviewState);
  try {
    return revocationsFromState(state);
  } finally { state.close(); }
}

function registry(path, trust, secret, createAt, witness) {
  const box = privateState(secret);
  const credentialScope = row => box.retryId('revoke',[row.tag,row.serial]);

  // A hold must be recoverable byte for byte, even if its reply is lost.
  function holdProposal(db,prior,pending) {
    const {retry,observed} = pending;
    const {day,seen} = clock();
    if (retry === CUTOFF) {
      // Fence the delayed close before retrying. Keep the observed clock
      // even when the witness did not accept a result for that day.
      assert(observed >= seen && Math.floor(observed / DAY) > day, 'cutoff time');
      db.prepare('UPDATE clock SET seen=?').run(observed);
      return;
    }
    const evidence = [pending.next.tip,prior.tip,prior.generation,pending.state,pending.patch];
    if (!isRevocation(retry)) {
      assert(observed === 0, 'unexpected edit time guard');
      db.prepare(`INSERT INTO held_edits(target,base,generation,state,patch,scope,intent,openedDay)
        VALUES(?,?,?,?,?,?,?,?)`).run(...evidence,...retry.split('.'),day);
      return;
    }
    const [scope,signature] = retry.split(':');
    const members = db.prepare('SELECT tag,serial,revoked,revision FROM members').iterate();
    const member = members.find(row => credentialScope(row) === scope);
    assert(member && !member.revoked, 'unmatched revocation evidence');
    // Legacy revocations carried a zero guard. Never invent a timestamp.
    if (observed) {
      assert(observed >= seen && Math.floor(observed / DAY) === day, 'revocation time');
      db.prepare('UPDATE clock SET seen=?').run(observed);
    }
    db.prepare(`INSERT INTO held_revocations(target,base,generation,state,patch,scope,observed,openedDay)
      VALUES(?,?,?,?,?,?,?,?)`).run(...evidence,scope,observed,day);
    if (signature) db.prepare('INSERT INTO revocation_proofs VALUES(?,?,?,?)')
      .run(pending.next.tip,member.tag,member.revision,signature);
  }

  const state = openDatabase(path, createAt !== undefined, stateQueries, witness, holdProposal, () => reviewQueries);
  const {db} = state;
  const clock = () => db.prepare('SELECT * FROM clock WHERE id=1').get();
  const find = tag => db.prepare('SELECT * FROM members WHERE tag=?').get(tag);
  if (createAt !== undefined) state.initialize(() => {
    assert(natural(createAt), 'clock');
    db.exec(schema);
    db.exec(reviewSchema);
    db.prepare('INSERT INTO clock VALUES(1,?,?,?,?)').run(createAt, Math.floor(createAt / DAY), GENESIS, box.id);
  });

  if (clock()?.keyId !== box.id) {
    state.close();
    box.clear();
    throw new Error('wrong registry key');
  }
  if (createAt === undefined) {
    try { db.exec(reviewSchema); }
    catch (error) {
      state.close();
      box.clear();
      throw error;
    }
  }
  db.function('readChoice', {directOnly:true}, (tag,holder,issuer,serial,validUntil,revoked,revision,sealed) =>
    box.open({tag,holder,issuer,serial,validUntil,revoked,revision,sealed}).choice);

  // Key revocations live in the same checkpointed pair as member records.
  // Load them only after the witness confirms the full registry snapshot.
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

  function change(now, apply, retry, observed = 0) {
    return write(() => {
      const c = clock();
      assert(natural(now) && now >= c.seen, 'clock rollback');
      assert(Math.floor(now / DAY) === c.day, 'close the previous day first');
      const result = apply();
      retryBeforeCutoff(c.day,now);
      db.prepare('UPDATE clock SET seen=?').run(now);
      return result;
    }, {retry,observed});
  }

  function requireClear(row) {
    const held = db.prepare('SELECT 1 FROM held_revocations WHERE scope=? AND resolvedDay IS NULL LIMIT 1')
      .get(credentialScope(row));
    assert(!held, 'pending revocation requires signed retry');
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
      requireClear(old);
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
      if (action !== 'WITHDRAW') requireClear(row);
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

  function acceptRevocation(row,scope) {
    box.open(row);
    db.prepare(`DELETE FROM revocation_proofs WHERE target IN
      (SELECT target FROM held_revocations WHERE scope=? AND resolvedDay IS NULL)`).run(scope);
    db.prepare(`UPDATE held_revocations SET resolvedDay=(SELECT day FROM clock)
      WHERE scope=? AND resolvedDay IS NULL`).run(scope);
    replace(row, {revoked:1}, null);
  }

  // Give each signed request another chance in the next authenticated write.
  // The witness accepts every change of that write or none. Never apply a held
  // patch, retry a changed credential or infer yesterday's eligibility from a retry.
  function retryBeforeCutoff(day,now) {
    // Read the whole list first. Accepting one request changes the tables it comes from.
    const candidates = db.prepare(`SELECT h.scope, p.tag, p.revision, p.signature FROM held_revocations h
      JOIN revocation_proofs p USING(target)
      JOIN members m ON m.tag=p.tag AND m.revision=p.revision
      WHERE h.resolvedDay IS NULL AND h.openedDay=? AND h.observed<=?
        AND m.revoked=0 AND m.validUntil>?
      ORDER BY h.generation`).all(day,now,now);
    let completed = 0;
    // Retry every verified request, so one quiet write before midnight is
    // enough. An unavailable issuer must not prevent other issuers from
    // reaching the witness.
    for (const pending of candidates) {
      const row = find(pending.tag);
      // An earlier request in this list may have revoked the same credential.
      if (!row || row.revoked || row.revision !== pending.revision) continue;
      assert.equal(credentialScope(row),pending.scope,'revocation scope mismatch');
      const proof = {id:row.issuer,signature:pending.signature};
      try { trust.check('issuer','revoke',[row.tag,row.serial],proof,now); }
      catch (error) {
        if (!(error instanceof assert.AssertionError)) throw error;
        continue;
      }
      acceptRevocation(row,pending.scope);
      // The limit counts the ones completed, so requests that cannot be
      // verified now never crowd out the ones behind them.
      if (++completed >= RETRIES) break;
    }
  }

  function revoke(fields, proof, now) {
    const scope = box.retryId('revoke',fields);
    return change(now, () => {
      const [tag, serial] = fields;
      assert(fields.length === 2 && token(tag) && natural(serial), 'revocation');
      const issuer = trust.check('issuer', 'revoke', fields, proof, now);
      const row = find(tag);
      assert(row && !row.revoked && row.issuer === issuer && row.serial === serial, 'unknown or stale credential');
      acceptRevocation(row,scope);
    }, scope+':'+proof?.signature, now);
  }

  function firstGap() {
    return db.prepare(`SELECT day AS start,
      COALESCE(json_extract(known,'$.issuerIssue'), 'unverified eligibility') AS reason FROM withheld_days
      UNION ALL SELECT firstDay, 'missed UTC cutoff' FROM missed_cutoffs
      ORDER BY start LIMIT 1`).get();
  }

  function withheld(day,gap) {
    const error = new Error(`Tally withheld through UTC day ${day}. First gap on day ${gap.start} (${gap.reason}). Independent review required.`);
    error.code = 'ERR_CUTOFF_WITHHELD';
    error.day = day;
    error.firstDay = gap.start;
    throw error;
  }

  // Thrown before anything is stored. The clock, the journal and every table
  // are as they were, so the caller can try again with the right time.
  function unacknowledged(skipped,missed) {
    const error = new Error(`Cutoff refused. It would record ${skipped} missed UTC day${skipped === 1 ? '' : 's'}, ` +
      `and the caller stated ${missed}. Nothing was changed.`);
    error.code = 'ERR_CUTOFF_GAP';
    error.missed = skipped;
    throw error;
  }

  // Preserve the actual cutoff refusal for retries, including after reopening.
  // Unexpected storage or trust failures must abort the transaction.
  function issuerIssueAt(issuer,cutoff) {
    try { trust.active('issuer',issuer,cutoff); }
    catch (error) {
      if (!(error instanceof assert.AssertionError) ||
          !['inactive mandate','untrusted role'].includes(error.message)) throw error;
      return error.message;
    }
    return null;
  }

  // `missed` is the number of whole UTC days the caller knows went by without
  // a count. A wrong clock reading alone must not move the private clock for
  // good, so a longer gap is recorded only when the caller states its exact
  // length. This shows that the caller agrees with itself, nothing more.
  function closeDay(now, missed = 0) {
    const result = write(() => {
      const c = clock();
      assert(natural(now) && now >= c.seen && natural(missed), 'cutoff');
      const day = Math.floor(now / DAY);
      const gap = firstGap();
      // A lost acknowledgement must give the operator the same handoff.
      if (day === c.day && gap) withheld(day,gap);
      assert(day > c.day, 'cutoff');
      if (day - c.day - 1 !== missed) unacknowledged(day - c.day - 1,missed);
      if (day > c.day+1) {
        // No historical snapshots exist. Record one bounded range at the
        // actual recovery time, without manufacturing daily totals.
        db.prepare('INSERT INTO missed_cutoffs VALUES(?,?,?)').run(c.day+1,day,now);
        db.prepare('UPDATE clock SET seen=?, day=?').run(now,day);
        return {gap:gap ?? firstGap()};
      }
      const cutoff = day * DAY;
      const pending = new Set(db.prepare('SELECT scope FROM held_revocations WHERE resolvedDay IS NULL')
        .all().map(r => r.scope));
      const uncertain = [], apart = [];
      const seen = new Map();
      const issuerIssues = new Map();
      const tally = {eligible: 0, cast: 0, off: 0, largest: 0};
      for (const row of db.prepare('SELECT * FROM members ORDER BY tag').iterate()) {
        const {choice} = box.open(row);
        if (row.revoked || row.validUntil <= cutoff) continue;
        if (!issuerIssues.has(row.issuer)) issuerIssues.set(row.issuer,issuerIssueAt(row.issuer,cutoff));
        const issue = issuerIssues.get(row.issuer);
        const scope = pending.size || issue ? credentialScope(row) : null;
        if (issue || pending.has(scope)) {
          // Preserve the sealed revision without copying tags or holder keys.
          uncertain.push({scope,revision:row.revision,sealed:Buffer.from(row.sealed).toString('hex')});
          apart.push(row.tag);
          continue;
        }
        const n = (seen.get(row.issuer) ?? 0) + 1;
        seen.set(row.issuer, n);
        tally.largest = Math.max(tally.largest, n);
        tally.eligible++;
        if (choice !== null) tally.cast++;
        if (choice === 'OFF') tally.off++;
      }
      // Compare SQL aggregates with a separate row scan of the same transaction.
      // The members set apart above are left out of both, so the figures kept
      // for a withheld day are checked the same way as a published count.
      const sql = db.prepare(`WITH current AS (
        SELECT issuer, readChoice(tag,holder,issuer,serial,validUntil,revoked,revision,sealed) AS choice
        FROM members WHERE revoked=0 AND validUntil>? AND tag NOT IN (SELECT value FROM json_each(?))
      ), groups AS (
        SELECT issuer, COUNT(*) n, COUNT(choice) votes, SUM(CASE WHEN choice='OFF' THEN 1 ELSE 0 END) pauses
        FROM current GROUP BY issuer)
        SELECT COALESCE(SUM(n),0) eligible, COALESCE(SUM(votes),0) cast,
        COALESCE(SUM(pauses),0) off, COALESCE(MAX(n),0) largest FROM groups`).get(cutoff,JSON.stringify(apart));
      assert.deepEqual(tally, {...sql}, 'counter disagreement');
      // An issuer signs a tag and serial, not an effective date. A later
      // retry cannot resolve a past cutoff. Keep the uncontested figures
      // and sealed exceptions private until independent review can bridge
      // the gap. Subsequent days cannot skip a link in the public chain.
      if (uncertain.length || gap) {
        const issuerIssue = [...issuerIssues.values()].find(Boolean);
        const known = JSON.stringify({...tally, issuers:[...seen], issuerIssue});
        db.prepare('INSERT INTO withheld_days VALUES(?,?,?)').run(day,known,JSON.stringify(uncertain));
        db.prepare('UPDATE clock SET seen=?, day=?').run(now,day);
        return {gap:gap ?? firstGap()};
      }
      const row = {day, ...tally, previous: c.tip};
      row.tip = fingerprint(row);
      db.prepare('INSERT INTO totals VALUES(?,?,?,?,?,?,?)')
        .run(day, row.eligible, row.cast, row.off, row.largest, row.previous, row.tip);
      db.prepare('UPDATE clock SET seen=?, day=?, tip=?').run(now, day, row.tip);
      return row;
    }, {retry:CUTOFF,observed:now});
    // Report the gap only after the private clock and evidence are durable.
    // Rolling this transaction back would deadlock every next-day withdrawal.
    if (result.gap) withheld(Math.floor(now / DAY),result.gap);
    return result;
  }

  return {enroll, edit, withdrawalStatus, revoke, closeDay,
    history: () => read(() => db.prepare('SELECT * FROM totals ORDER BY day').all().map(r => ({...r}))),
    close() { trust.unbind(keys); state.close(); box.clear(); }};
}
module.exports = {registry, loadKeyRevocations, issuedRegistry, issuedIdentity};
