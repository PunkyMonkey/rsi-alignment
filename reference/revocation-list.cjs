// Witness-checked revocation lists. The issued set stays in this module.
'use strict';
const assert = require('node:assert/strict');

const issued = new WeakSet();

function confirmed(handle) {
  return require('./database.cjs').confirmedOpen(handle);
}

function issueRevocations(ids) {
  assert(Array.isArray(ids), 'revocations');
  const list = Object.freeze([...ids]);
  issued.add(list);
  return list;
}

function issuedRevocations(list) {
  return issued.has(list);
}

function revocationsFromState(state) {
  assert(state && typeof state.read === 'function', 'revocations unloaded');
  return state.read(() => {
    assert(confirmed(state) || confirmed(state.db), 'revocations unloaded');
    return issueRevocations(state.db.prepare('SELECT id FROM key_revocations ORDER BY id').all().map(row => row.id));
  });
}

function revocationsFromOpenDb(db) {
  assert(confirmed(db), 'revocations unloaded');
  return issueRevocations(db.prepare('SELECT id FROM key_revocations ORDER BY id').all().map(row => row.id));
}

module.exports = {issuedRevocations, revocationsFromState, revocationsFromOpenDb};
