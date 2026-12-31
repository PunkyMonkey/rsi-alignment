// A fresh local process for each test. Editor processes also need the registry storage key.
'use strict';
const fs = require('node:fs');
const {createPublicKey} = require('node:crypto');
const {trust} = require('../../reference/proofs.cjs');
const {registry, loadKeyRevocations} = require('../../reference/registry.cjs');
const {connection} = require('./witness.cjs');
const {provider} = require('../../reference/provider.cjs');

const task = JSON.parse(fs.readFileSync(0, 'utf8'));
const pin = task.registryWitness || task.witness;
const authority = trust(task.roster.map(r => ({...r, publicKey: createPublicKey(r.publicKey)})), pin);
// Fault injection is confined to this disposable child. Stop at the real
// SQLite boundary without adding a debug switch to the storage implementation.
if (task.interrupt === 'duringRepair' || task.interrupt === 'afterCommit') {
  const proto = require('node:sqlite').DatabaseSync.prototype;
  const apply = proto.applyChangeset;
  const exec = proto.exec;
  proto.applyChangeset = function(...args) {
    const result = apply.call(this,...args);
    if (result && task.interrupt === 'duringRepair') process.exit(74);
    return result;
  };
  proto.exec = function(sql) {
    const local = task.interrupt === 'afterCommit' && sql === 'COMMIT' &&
      this.prepare('PRAGMA database_list').all().some(row => row.name === 'localpin');
    const result = exec.call(this,sql);
    if (local) process.exit(75);
    return result;
  };
}
function workerWitness() {
  const witness = connection(task.witness);
  if (task.interrupt === 'beforeWitness' || task.interrupt === 'afterWitness') {
    // Synthetic crash between the separate witness commit and local commit.
    const exchange = witness.exchange;
    witness.exchange = request => {
      if (request.next !== null && task.interrupt === 'beforeWitness') process.exit(72);
      const proof = exchange(request);
      if (request.next !== null) process.exit(73);
      return proof;
    };
  }
  return witness;
}
let result;
if (task.kind === 'edit') {
  const db = registry(task.path, authority, Buffer.from(task.secret,'base64'), undefined, workerWitness());
  try {
    result = {revision: db.edit(...task.request)};
  } catch (error) {
    if (error.message !== 'stale revision') throw error;
    result = {conflict: true};
  } finally {
    db.close();
  }
} else if (task.kind === 'check') {
  // Two fixed local file writes stand in for a protected and a covered task.
  fs.appendFileSync(task.path + '.protected', task.now + '\n');
  authority.remember(loadKeyRevocations(task.registry, connection(task.registryWitness)));
  const gate = provider(task.path, task.enrollment, authority, task.initial, workerWitness());
  try {
    result = gate.check(task.now, task.packet);
    if (result.allowed) fs.appendFileSync(task.path + '.covered', task.now + '\n');
  } finally {
    gate.close();
  }
} else throw new Error('unknown test');
process.stdout.write(JSON.stringify(result));
