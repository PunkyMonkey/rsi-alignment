'use strict';
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
const { openSync, closeSync, statSync } = require('node:fs');
const assert = require('node:assert/strict');

const {connect} = require('./witness.cjs');

// A local checkpoint detects mismatched files. A separate witness detects
// restoration of a consistent old pair while its own state remains current.
function openDatabase(path, create, queries, witness) {
  const confirm = connect(witness);
  const {stream, publicKey} = witness;
  const checkpoint = path + '.checkpoint.sqlite';
  for (const name of [path, checkpoint]) {
    if (create) closeSync(openSync(name, 'wx', 0o600));
    else assert(statSync(name).isFile(), 'missing state');
  }
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY;');
    db.prepare('ATTACH DATABASE ? AS localpin').run(checkpoint);
    // Multi-file transactions need on-disk rollback journals, never WAL.
    for (const schema of ['main','localpin']) {
      const mode = db.prepare('PRAGMA ' + schema + '.journal_mode').get().journal_mode;
      assert.equal(mode, 'delete', 'requires DELETE journals');
      db.exec('PRAGMA ' + schema + '.synchronous=FULL;');
    }
  } catch (error) {
    db.close();
    throw error;
  }

  // Full scans are intentional in this small local reference. Queries specify
  // stable ordering and include the sealed bytes, never plaintext choices.
  function fingerprint() {
    const hash = createHash('sha256');
    for (const sql of queries) {
      hash.update(sql + '\n');
      for (const row of db.prepare(sql).iterate()) hash.update(JSON.stringify(row) + '\n');
    }
    return hash.digest('hex');
  }

  // A write reserves both files before checking the previous state. No read
  // or update can bless a stale primary by replacing its checkpoint first.
  function transaction(action, operation) {
    const init = operation === 'init';
    const read = operation === 'read';
    db.exec(read ? 'BEGIN' : 'BEGIN IMMEDIATE');
    try {
      let prior = null;
      if (init) {
        assert(create, 'existing database');
        db.exec(`CREATE TABLE localpin.anchor (id INTEGER PRIMARY KEY CHECK(id=1),
          stream TEXT NOT NULL, publicKey TEXT NOT NULL,
          generation INTEGER NOT NULL CHECK(generation>0), tip TEXT NOT NULL) STRICT`);
      } else {
        prior = db.prepare('SELECT generation,tip,stream,publicKey FROM localpin.anchor WHERE id=1').get();
        assert(prior?.stream === stream && prior?.publicKey === publicKey, 'wrong witness binding');
        assert(prior.tip === fingerprint(), 'state checkpoint mismatch');
        confirm(prior, null);
      }
      const result = action();
      if (!read) {
        const next = fingerprint();
        db.prepare('INSERT OR REPLACE INTO localpin.anchor VALUES(1,?,?,?,?)')
          .run(stream, publicKey, (prior?.generation ?? 0) + 1, next);
        // Advance the witness first. A lost reply or failed local commit can
        // leave the witness ahead. Stop on disagreement, never auto-reseed.
        confirm(prior, next);
      }
      db.exec('COMMIT');
      return result;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }
  function initialize(action) {
    try { return transaction(action, 'init'); }
    catch (error) { db.close(); throw error; }
  }
  return {db, initialize, write: f => transaction(f, 'write'),
    read: f => transaction(f, 'read')};
}
module.exports = {openDatabase};
