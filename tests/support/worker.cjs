// A fresh local process for each test. Editor processes also need the registry storage key.
'use strict';
const fs = require('node:fs');
const {createPublicKey} = require('node:crypto');
const {trust} = require('../../reference/proofs.cjs');
const {registry} = require('../../reference/registry.cjs');
const {connection} = require('./witness.cjs');
const {provider} = require('../../reference/provider.cjs');

const task = JSON.parse(fs.readFileSync(0, 'utf8'));
const authority = trust(task.roster.map(r => ({...r, publicKey: createPublicKey(r.publicKey)})));
function workerWitness() {
  const witness = connection(task.witness);
  if (task.interruptAfterWitness === true) {
    // Synthetic crash between the separate witness commit and local commit.
    const exchange = witness.exchange;
    witness.exchange = request => {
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
  const gate = provider(task.path, task.enrollment, authority, task.initial, workerWitness());
  try {
    result = gate.check(task.now, task.packet);
    if (result.allowed) fs.appendFileSync(task.path + '.covered', task.now + '\n');
  } finally {
    gate.close();
  }
} else throw new Error('unknown test');
process.stdout.write(JSON.stringify(result));
