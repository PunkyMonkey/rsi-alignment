'use strict';
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
const { openSync, closeSync, statSync } = require('node:fs');
const assert = require('node:assert/strict');

const {connect, WitnessMismatch} = require('./witness.cjs');
const {genesis, version, journal, holdEvidence, isEdit, canHold} = require('./redo.cjs');

const confirmed = new WeakSet();
const captured = new WeakMap();
const REVOCATION_QUERY = 'SELECT id FROM key_revocations ORDER BY id';

function confirmedOpen(handle) {
  return confirmed.has(handle);
}

function capturedRevocations(target) {
  const open = captured.get(target);
  assert(open && confirmed.has(target), 'revocations unloaded');
  assert(open.connection.prepare === open.prepare, 'revocations unloaded');
  const rows = open.prepare.call(open.connection, open.query).all();
  return {ids: rows.map(row => row.id), identity: open.identity};
}

// Synthetic, single-host storage. The local pair commits together. The redo
// slot must survive a rollback of that pair. The witness holds only digests.
function openDatabase(path, create, queries, witness, holdProposal, extensions = () => []) {
  const confirm = connect(witness);
  const {stream, publicKey} = witness;
  const checkpoint = path + '.checkpoint.sqlite';
  const redo = path + '.redo.sqlite';
  for (const name of [path, checkpoint, redo]) {
    if (create) closeSync(openSync(name, 'wx', 0o600));
    else assert(statSync(name).isFile(), 'missing state');
  }
  const db = new DatabaseSync(path);
  const connection = db;
  const prepare = db.prepare;
  const identity = Object.freeze({stream, publicKey});
  let slot;
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY;');
    db.prepare('ATTACH DATABASE ? AS localpin').run(checkpoint);
    for (const schema of ['main','localpin']) {
      const mode = db.prepare('PRAGMA ' + schema + '.journal_mode').get().journal_mode;
      assert.equal(mode, 'delete', 'requires DELETE journals');
      db.exec('PRAGMA ' + schema + '.synchronous=FULL;');
    }
    slot = journal(redo,create);
  } catch (error) {
    db.close();
    throw error;
  }
  let handle;
  function markConfirmed() {
    confirmed.add(db);
    if (handle) confirmed.add(handle);
  }
  function close() {
    confirmed.delete(db);
    captured.delete(db);
    if (handle) {
      confirmed.delete(handle);
      captured.delete(handle);
    }
    try { db.close(); } finally { slot.close(); }
  }

  function fingerprint() {
    const hash = createHash('sha256');
    for (const sql of queries) {
      hash.update(sql + '\n');
      for (const row of db.prepare(sql).iterate()) hash.update(JSON.stringify(row) + '\n');
    }
    // An empty extension must preserve existing checkpoints and pending patches.
    for (const sql of extensions(db)) {
      for (const row of db.prepare(sql).iterate()) hash.update(sql + '\n' + JSON.stringify(row) + '\n');
    }
    return hash.digest('hex');
  }

  function pin(next) {
    db.prepare('INSERT OR REPLACE INTO localpin.anchor VALUES(1,?,?,?,?,?)')
      .run(stream,publicKey,next.generation,next.tip,next.evidence);
  }

  function initialize(action) {
    try {
      db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE localpin.anchor (id INTEGER PRIMARY KEY CHECK(id=1),
          stream TEXT NOT NULL, publicKey TEXT NOT NULL, generation INTEGER NOT NULL CHECK(generation>0),
          tip TEXT NOT NULL, evidence TEXT NOT NULL) STRICT`);
      action();
      const first = version(stream,publicKey,1,fingerprint(),genesis);
      pin(first);
      confirm(null,first.tip);
      db.exec('COMMIT');
      markConfirmed();
    } catch (error) {
      close();
      throw error;
    }
  }

  function checkedBase() {
    const prior = db.prepare('SELECT * FROM localpin.anchor WHERE id=1').get();
    assert(prior?.stream === stream && prior?.publicKey === publicKey, 'wrong witness binding');
    const expected = version(stream,publicKey,prior.generation,fingerprint(),prior.evidence);
    assert(prior.tip === expected.tip, 'state checkpoint mismatch');
    return expected;
  }

  // Only a version mismatch permits checking a different candidate.
  // Missing storage, bad signatures and transport failures stop the operation.
  function matches(head) {
    try { confirm(head,null); return true; }
    catch (error) {
      if (error instanceof WitnessMismatch) return false;
      throw error;
    }
  }

  function finish(pending, late = false) {
    const {next, state, patch} = pending;
    if (patch.length) assert(db.applyChangeset(patch), 'recovery conflict');
    assert(fingerprint() === state, 'recovery state mismatch');
    pin(next);
    db.exec('COMMIT');
    // A late proposal leaves the journal as it is. The slot still holds the
    // newest proposal for the version before, and its clock binds the next request.
    if (!late) slot.clear(next.tip);
  }

  // Preserve the original journal until the database and checkpoint commit.
  // Reconstruct the same alternative version on restart.
  // The two successors compete for the same witness generation. Only one wins.
  function hold(prior,pending,propose) {
    const target = pending.next.tip;
    // A signed request that a late proposal overtook is recorded with the
    // version it was made from, one step before the current one.
    const origin = pending.overtaken ?? prior;
    holdProposal(db,origin,pending);
    const next = version(stream,publicKey,prior.generation+1,fingerprint(),holdEvidence(origin.tip,target));
    if (propose) confirm(prior,next.tip);
    else confirm(next,null);
    pin(next);
    db.exec('COMMIT');
    slot.clear(target,next.tip);
  }

  function current(guard,write) {
    // Allow a lost race, a repair and a final verification. Never act on
    // state from a previous lock acquisition.
    for (let attempt = 0; attempt < 3; attempt++) {
      db.exec('BEGIN IMMEDIATE');
      const prior = checkedBase();
      const pending = slot.candidate(prior);
      const recoverable = holdProposal && canHold(pending?.retry);
      if (!matches(prior)) {
        if (pending?.next && !pending.overtaken && matches(pending.next)) finish(pending);
        else {
          // A proposal this client replaced may have reached the witness
          // afterwards. Complete it exactly as an accepted proposal in the slot.
          // The slot keeps the newest proposal. If that one carries a signed
          // intent, the next pass sets it aside like any interrupted signed
          // request. Nothing signed is discarded.
          const late = slot.replaced(prior).find(entry => matches(entry.next));
          if (late) finish(late,true);
          else if (pending?.next && recoverable) hold(prior,pending,false);
          else throw new WitnessMismatch();
        }
        continue;
      }
      markConfirmed();
      if (recoverable) {
        // Holder status can be read directly. Fence other proposals
        // before serving the registry so a delayed proposal cannot win later.
        if (!write && isEdit(pending.retry)) return {prior, outstanding:pending.retry};
        try { hold(prior,pending,true); }
        catch (error) {
          // A delayed original may have won after the predecessor check.
          if (!(error instanceof WitnessMismatch)) throw error;
          db.exec('ROLLBACK');
        }
        continue;
      }
      if (pending?.committed) slot.clear(pending.target,prior.tip);
      // A proposal that a late one overtook can never be accepted. It only
      // keeps its clock for the next write. A read changes nothing and is served.
      else if (pending && !(pending.superseded && !write)) {
        assert(!pending.retry || guard.retry, 'pending consent requires signed retry');
        assert(guard.observed >= pending.observed, 'clock before interrupted check');
      }
      return {prior, required:pending?.retry};
    }
    throw new Error('state changed during recovery, retry operation');
  }

  function transaction(action, write, {retry = '',observed = 0} = {}) {
    try {
      const guard = {retry,observed};
      const {prior, required, outstanding} = current(guard,write);
      if (!write) {
        const result = action(outstanding);
        db.exec('COMMIT');
        return result;
      }
      const session = db.createSession({db:'main'});
      let result, next;
      try {
        result = action();
        // Compare intent only after normal credential and signature checks.
        // A mismatch rolls the tentative action back before it can escape.
        assert(!required || required === retry, 'pending consent requires signed retry');
        next = slot.prepare(prior,fingerprint(),session.patchset(),guard);
      } finally { session.close(); }
      pin(next);
      confirm(prior,next.tip);
      db.exec('COMMIT');
      slot.clear(next.tip);
      return result;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }
  handle = {db, close, initialize, write: (f,guard) => transaction(f,true,guard), read: f => transaction(f,false)};
  const open = {connection, prepare, query: REVOCATION_QUERY, identity};
  captured.set(db, open);
  captured.set(handle, open);
  return handle;
}
module.exports = {openDatabase, confirmedOpen, capturedRevocations};
