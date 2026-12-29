// Rehearsal only. A separately retained SQLite store remembers one current
// generation and fingerprint per stream. The test host controls both sides.
// No credentials, preference records or lease requests cross this interface.
'use strict';
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {randomBytes, generateKeyPairSync, createPrivateKey, createPublicKey} = require('node:crypto');
const {openSync, closeSync} = require('node:fs');
const {keyId, decodeHolder, checkSignature, signAs, natural, exact} = require('./proofs.cjs');

class WitnessMismatch extends Error {
  constructor() { super('witness mismatch'); }
}

const KIND = 'state-witness-v1';
const EMPTY = '0'.repeat(64);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

// Explicit, exclusive provisioning. Never reconstruct a lost witness from a
// client backup. The private key is disposable trial material, held here only.
function provision(path) {
  closeSync(openSync(path, 'wx', 0o600));
  const db = new DatabaseSync(path);
  try {
    const {publicKey, privateKey} = generateKeyPairSync('ed25519');
    db.exec(`
      CREATE TABLE identity(id INTEGER PRIMARY KEY CHECK(id=1), secret BLOB NOT NULL) STRICT;
      CREATE TABLE heads(stream TEXT PRIMARY KEY, generation INTEGER NOT NULL, tip TEXT NOT NULL) STRICT;
    `);
    db.prepare('INSERT INTO identity VALUES (1,?)')
      .run(privateKey.export({format:'der',type:'pkcs8'}));
    return keyId(publicKey);
  } finally { db.close(); }
}

function fields(request) {
  assert(exact(request, ['publicKey','stream','nonce','generation','tip','next']), 'witness request shape');
  const {stream, nonce, generation, tip, next} = request;
  assert(hash(stream) && hash(nonce) && hash(tip) && natural(generation) &&
    natural(generation+1) && (next === null || hash(next)), 'witness request fields');
  assert(generation > 0 || (tip === EMPTY && next !== null), 'uninitialized witness');
  return [stream,nonce,generation,tip,next === null ? 'check' : 'advance',next ?? tip];
}

// Trusted local transport only. A caller cannot overwrite a newer head with
// a stale one. Sign a response only after the witness transaction commits.
function respond(path, request) {
  const tuple = fields(request);
  const {stream, generation, tip, next} = request;
  closeSync(openSync(path,'r+')); // Missing storage must not bootstrap a new key.
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; BEGIN IMMEDIATE');
    const row = db.prepare('SELECT secret FROM identity WHERE id=1').get();
    const privateKey = createPrivateKey({key:Buffer.from(row.secret), format:'der',type:'pkcs8'});
    assert(keyId(createPublicKey(privateKey)) === request.publicKey, 'unexpected witness key');
    const old = db.prepare('SELECT generation, tip FROM heads WHERE stream=?').get(stream);
    if (generation === 0) {
      assert(!old, 'witness already initialized');
      db.prepare('INSERT INTO heads VALUES(?,1,?)').run(stream,next);
    } else {
      if (!old || old.generation !== generation || old.tip !== tip) throw new WitnessMismatch();
      if (next !== null) {
        const update = db.prepare(`UPDATE heads SET generation=generation+1, tip=?
          WHERE stream=? AND generation=? AND tip=?`).run(next,stream,generation,tip);
        assert.equal(update.changes, 1, 'witness conflict');
      }
    }
    db.exec('COMMIT');
    return signAs({id:'witness',privateKey},KIND,tuple);
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  } finally { db.close(); }
}

// The stream and public key come from outside the restored files. The client
// verifies the exact operation, predecessor, proposed tip and a fresh nonce.
function connect(config) {
  assert(config && hash(config.stream) && typeof config.exchange === 'function', 'witness required');
  const {stream, exchange, publicKey} = config;
  const key = decodeHolder(publicKey);
  return (prior, next) => {
    const request = Object.freeze({publicKey,stream,nonce:randomBytes(32).toString('hex'),
      generation:prior?.generation ?? 0,tip:prior?.tip ?? EMPTY,next});
    const tuple = fields(request);
    const proof = exchange(request);
    assert(proof?.id === 'witness', 'missing witness confirmation');
    checkSignature(key, KIND, tuple, proof);
  };
}
module.exports = {provision, respond, connect, WitnessMismatch};
