// Witness-checked revocation lists. The issued set stays in this module.
'use strict';
const assert = require('node:assert/strict');

const issued = new WeakMap();

function issueRevocations(ids, identity) {
  assert(Array.isArray(ids), 'revocations');
  assert(identity && typeof identity.stream === 'string' && typeof identity.publicKey === 'string',
    'revocations unloaded');
  const list = Object.freeze([...ids]);
  issued.set(list, identity);
  return list;
}

function issuedRevocations(list) {
  return issued.has(list);
}

function issuedIdentity(list) {
  assert(issued.has(list), 'revocations unloaded');
  return issued.get(list);
}

function revocationsFromState(state) {
  assert(state && typeof state.read === 'function', 'revocations unloaded');
  return state.read(() => {
    const {ids, identity} = require('./database.cjs').capturedRevocations(state);
    return issueRevocations(ids, identity);
  });
}

function revocationsFromOpenDb(db) {
  const {ids, identity} = require('./database.cjs').capturedRevocations(db);
  return issueRevocations(ids, identity);
}

module.exports = {issuedRevocations, issuedIdentity, revocationsFromState, revocationsFromOpenDb};
