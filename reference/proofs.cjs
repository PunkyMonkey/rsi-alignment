// Local rehearsal only. No production credential, network or key store.
'use strict';
const { createHash, sign, verify, createPublicKey } = require('node:crypto');
const assert = require('node:assert/strict');

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const STEP = 6 * HOUR;
const SUNSET = Date.UTC(2046, 0, 1);
const DOMAIN = 'rsi-alignment/local-rehearsal/v1';
const natural = n => Number.isSafeInteger(n) && n >= 0;
const token = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(s);
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));

function keyId(publicKey) {
  assert(publicKey.type === 'public' && publicKey.asymmetricKeyType === 'ed25519', 'public key');
  return publicKey.export({type: 'spki', format: 'der'}).toString('base64url');
}

function decodeHolder(encoded) {
  assert(token(encoded), 'key encoding');
  const key = createPublicKey({key: Buffer.from(encoded, 'base64url'), type: 'spki', format: 'der'});
  assert.equal(keyId(key), encoded, 'noncanonical key');
  return key;
}

// Only ordered, flat tuples of ASCII tokens and safe unsigned integers are signed.
// Each verifier reconstructs the expected tuple and role from its own context.
function message(kind, id, fields) {
  assert(token(kind) && token(id) && Array.isArray(fields) && fields.length <= 32, 'message');
  for (const field of fields) assert(token(field) || natural(field), 'field');
  return Buffer.from(JSON.stringify([DOMAIN, kind, id, fields]));
}

function signAs(signer, kind, fields) {
  const { id, privateKey } = signer;
  assert.equal(privateKey.asymmetricKeyType, 'ed25519');
  return {id, signature: sign(null, message(kind, id, fields), privateKey).toString('base64url')};
}

function checkSignature(key, kind, fields, proof) {
  assert(exact(proof, ['id', 'signature']) && token(proof.signature), 'signature shape');
  const bytes = Buffer.from(proof.signature, 'base64url');
  assert(bytes.length === 64 && bytes.toString('base64url') === proof.signature, 'signature encoding');
  assert(verify(null, message(kind, proof.id, fields), key, bytes), 'bad signature');
}

// Roster comes from the local operator, never from the signed request.
// A key cannot occupy multiple seats or roles. Expired mandates cannot sign.
function trust(roster) {
  const entries = new Map();
  const keys = new Set();
  for (const {id, role, publicKey, from, until, human} of roster) {
    const key = keyId(publicKey);
    assert(token(id) && token(role) && !entries.has(id) && !keys.has(key), 'duplicate or invalid seat');
    assert(natural(from) && natural(until) && from < until && typeof human === 'boolean', 'mandate');
    entries.set(id, {role, publicKey, from, until: human ? Math.min(until, SUNSET) : until});
    keys.add(key);
  }
  const revoked = new Set();
  function active(role, id, now) {
    const entry = entries.get(id);
    assert(entry && entry.role === role && !revoked.has(id), 'untrusted role');
    assert(natural(now) && entry.from <= now && now < entry.until, 'inactive mandate');
    return entry.publicKey;
  }
  function check(role, kind, fields, proof, now) {
    checkSignature(active(role, proof?.id, now), kind, fields, proof);
    return proof.id;
  }
  function quorum(kind, fields, proofs, now) {
    assert(Array.isArray(proofs) && proofs.length >= 8 && proofs.length <= 12, 'quorum');
    assert.equal([...entries.values()].filter(e => e.role === 'council').length, 12, 'roster size');
    const ids = new Set();
    for (const proof of proofs) ids.add(check('council', kind, fields, proof, now));
    assert.equal(ids.size, proofs.length, 'duplicate signer');
  }
  return {active, check, quorum, revoke: id => revoked.add(id)};
}

module.exports = {HOUR, DAY, STEP, SUNSET, natural, token, digest, exact, keyId, decodeHolder,
  signAs, checkSignature, trust};
