// Witness-checked revocation lists. The issued set stays in this module.
'use strict';
const assert = require('node:assert/strict');

const issued = new WeakSet();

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
  return issueRevocations(state.read(() =>
    state.db.prepare('SELECT id FROM key_revocations ORDER BY id').all().map(row => row.id)));
}

function revocationsFromOpenDb(db) {
  return issueRevocations(db.prepare('SELECT id FROM key_revocations ORDER BY id').all().map(row => row.id));
}

module.exports = {issuedRevocations, revocationsFromState, revocationsFromOpenDb};
