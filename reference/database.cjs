'use strict';
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
const { openSync, closeSync, statSync } = require('node:fs');
const assert = require('node:assert/strict');

// Keep a separate checkpoint for accidental one-file restoration or row
// corruption. A hostile host can replace BOTH files. This is not a remote log.
function openDatabase(path, create, queries) {
  const checkpoint = path + '.checkpoint.sqlite';
  for (const name of [path, checkpoint]) {
    if (create) closeSync(openSync(name, 'wx', 0o600));
    else assert(statSync(name).isFile(), 'missing state');
  }
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY;');
    db.prepare('ATTACH DATABASE ? AS witness').run(checkpoint);
    // Multi-file transactions need on-disk rollback journals, never WAL.
    for (const schema of ['main','witness']) {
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
      if (init) {
        assert(create, 'existing database');
        db.exec('CREATE TABLE witness.anchor (id INTEGER PRIMARY KEY CHECK(id=1), tip TEXT NOT NULL) STRICT');
      } else {
        const anchor = db.prepare('SELECT tip FROM witness.anchor WHERE id=1').get();
        assert(anchor && anchor.tip === fingerprint(), 'state checkpoint mismatch');
      }
      const result = action();
      if (!read) {
        db.prepare('INSERT OR REPLACE INTO witness.anchor VALUES(1,?)').run(fingerprint());
      }
      db.exec('COMMIT');
      return result;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }
  return {db, initialize: f => transaction(f, 'init'), write: f => transaction(f, 'write'),
    read: f => transaction(f, 'read')};
}
module.exports = {openDatabase};
