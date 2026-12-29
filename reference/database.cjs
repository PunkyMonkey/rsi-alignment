'use strict';
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
const { openSync, closeSync, statSync } = require('node:fs');
const assert = require('node:assert/strict');

const {connect} = require('./witness.cjs');
const {genesis, version, journal} = require('./redo.cjs');

// Synthetic, single-host storage. The local pair commits together. The redo
// slot must survive a rollback of that pair. The witness holds only digests.
function openDatabase(path, create, queries, witness) {
  const confirm = connect(witness);
  const {stream, publicKey} = witness;
  const checkpoint = path + '.checkpoint.sqlite';
  const redo = path + '.redo.sqlite';
  for (const name of [path, checkpoint, redo]) {
    if (create) closeSync(openSync(name, 'wx', 0o600));
    else assert(statSync(name).isFile(), 'missing state');
  }
  const db = new DatabaseSync(path);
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
  function close() {
    try { db.close(); } finally { slot.close(); }
  }

  function fingerprint() {
    const hash = createHash('sha256');
    for (const sql of queries) {
      hash.update(sql + '\n');
      for (const row of db.prepare(sql).iterate()) hash.update(JSON.stringify(row) + '\n');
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

  // A failed check never authorizes a replay. Ask for a fresh signature
  // over the one possible successor before decoding any patch bytes.
  function finish(pending) {
    const {next, state, patch} = pending;
    confirm(next,null);
    if (patch.length) assert(db.applyChangeset(patch), 'recovery conflict');
    assert(fingerprint() === state, 'recovery state mismatch');
    pin(next);
    db.exec('COMMIT');
    slot.clear(next.tip);
  }

  function current(guard) {
    // Commit any repair before the next action can replace its evidence.
    // A racing process may have moved the state. Re-lock and verify it again.
    for (let attempt = 0; ; attempt++) {
      db.exec('BEGIN IMMEDIATE');
      const prior = checkedBase();
      const pending = slot.candidate(prior);
      try {
        confirm(prior,null);
      } catch (error) {
        if (!pending || pending.committed || attempt > 0) throw error;
        finish(pending);
        continue;
      }
      // The witness still confirms the predecessor. An unaccepted patch can
      // only restrict access. The normal action must validate its inputs anew.
      if (pending?.committed) slot.clear(prior.tip);
      else if (pending) {
        assert(!pending.retry || guard.retry, 'pending consent requires signed retry');
        assert(guard.observed >= pending.observed, 'clock before interrupted check');
      }
      return {prior, required:pending?.retry};
    }
  }

  function transaction(action, write, {retry = '',observed = 0} = {}) {
    try {
      const guard = {retry,observed};
      const {prior, required} = current(guard);
      if (!write) {
        const result = action();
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
  return {db, close, initialize, write: (f,guard) => transaction(f,true,guard), read: f => transaction(f,false)};
}
module.exports = {openDatabase};
