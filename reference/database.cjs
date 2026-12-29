'use strict';
const { DatabaseSync } = require('node:sqlite');
const { openSync, closeSync, statSync } = require('node:fs');
const assert = require('node:assert/strict');

// Creation and recovery are explicit. A missing file is never silently recreated.
function openDatabase(path, create) {
  if (create) closeSync(openSync(path, 'wx', 0o600));
  else assert(statSync(path).isFile(), 'missing state');
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL; PRAGMA trusted_schema = OFF;');
  return db;
}

// Reserve the writer slot before reading the current revision or lease.
function transaction(db, action) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

module.exports = {openDatabase, transaction};
