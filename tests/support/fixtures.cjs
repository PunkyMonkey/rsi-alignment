// Fresh trial keys. Only the witness key lives in its disposable store.
'use strict';
const {generateKeyPairSync, randomBytes} = require('node:crypto');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join, resolve} = require('node:path');
const {provision} = require('../../reference/witness.cjs');
const {connection} = require('./witness.cjs');
const {DAY, STEP, keyId, signAs, trust} = require('../../reference/proofs.cjs');
const {registry} = require('../../reference/registry.cjs');
const {decision} = require('../../reference/tally.cjs');
const {leaseFields} = require('../../reference/provider.cjs');
const {auditFields} = require('../../reference/coverage.cjs');

const START = Date.UTC(2027, 0, 1);

function key(id, role) {
  return {id, role, ...generateKeyPairSync('ed25519'), from: 0,
    until: Date.UTC(2050, 0, 1), human: role === 'council'};
}

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'rsi-trial-'));
  const witnessDir = mkdtempSync(join(tmpdir(), 'rsi-witness-'));
  // Assign one disposable store and signing key per synthetic client.
  // Keep the original pin across retries, including when a store disappears.
  const configs = new Map();
  function witnessConfig(path) {
    const client = resolve(path);
    if (!configs.has(client)) {
      const stream = randomBytes(32).toString('hex');
      const file = join(witnessDir, stream + '.sqlite');
      configs.set(client, Object.freeze({file, publicKey:provision(file), stream}));
    }
    return configs.get(client);
  }
  const witness = (path, separate) => connection(witnessConfig(path), separate);
  const team = (role, n) => Array.from({length:n}, (_, i) => key(role + i, role));
  const issuers = team('issuer', 6), council = team('council', 12);
  const labs = team('lab', 2), providers = team('provider', 2);
  const auditors = team('auditor', 2), evaluator = key('eval', 'evaluator');
  const holders = team('holder', 100);
  const roster = [...issuers, ...council, ...labs, ...providers, ...auditors, evaluator]
    .map(({privateKey, ...entry}) => entry);
  const file = join(dir,'registry.sqlite');
  const pinned = witnessConfig(file);
  const authority = trust(roster, pinned);
  const secret = randomBytes(32);
  const records = registry(file, authority, secret, START, witness(file));
  let closed = false;
  const closeRecords = records.close.bind(records);
  records.close = () => {
    if (closed) return;
    closeRecords();
    closed = true;
  };

  function credential(i, issuer = issuers[i % issuers.length], serial = 1, now = START, until = now + 90*DAY) {
    const holder = holders[i];
    const fields = [holder.id, keyId(holder.publicKey), serial, now, until];
    return [fields, signAs(issuer, 'credential', fields), signAs(holder, 'accept', [issuer.id, ...fields]), now];
  }
  function edit(i, revision, action, now = START) {
    const holder = holders[i];
    const fields = [holder.id, revision, action, now, now + 60000];
    return [fields, signAs(holder, 'edit', fields), now];
  }
  function status(i,revision,now = START) {
    const holder = holders[i];
    const fields = [holder.id,revision,now,now+60000];
    return [fields,signAs(holder,'withdrawal-status',fields),now];
  }
  function populate(off = 11) {
    for (let i=0; i<holders.length; i++) {
      records.enroll(...credential(i));
      if (i < 20) records.edit(...edit(i, 0, i < off ? 'OFF' : 'ON'));
    }
  }
  function scope(i = 0) {
    return {provider: providers[i].id, lab: labs[i].id, capacity:'highest', release:'demo', revision:'v1'};
  }
  function packet(i, now, history = records.history()) {
    const result = decision(history, checkpoint(history[0]), Math.floor(now / DAY));
    const fields = leaseFields(scope(i), result, Math.floor(now / STEP) * STEP);
    const quorum = council.slice(0,8).map(k => signAs(k, 'trial-window', fields));
    if (result.signal === 'OFF') return {history, quorum};
    return {history, quorum, lab: signAs(labs[i], 'release', fields),
      provider: signAs(providers[i], 'enrolled', fields),
      evaluator: signAs(evaluator, 'pass-no-hold', fields),
      auditor: signAs(auditors[0], 'inspection-pass', fields)};
  }
  function report(day) {
    return {day, totalUpper: 100, highestUpper: 20, globalBps: 9900,
      units: [['a','highest',19,'tested',day], ['b','other',76,'tested',day],
        ['c','highest',1,'exempt',day], ['d','other',4,'outside',day]],
      groups: [['north',9500,'available'], ['south',9950,'available']]};
  }
  const certify = r => auditors.map(a => signAs(a, 'inventory', auditFields(r)));
  function cleanup() {
    records.close();
    secret.fill(0);
    rmSync(dir, {recursive:true, force:true});
    rmSync(witnessDir, {recursive:true, force:true});
  }
  return {dir, file, witnessConfig, witness, secret, records, authority, roster, holders, issuers, council, auditors,
    labs, providers, scope, packet, credential, edit, status, populate, report, certify, cleanup};
}

function checkpoint(row) {
  return {day:row.day, tip:row.tip};
}
module.exports = {START, fixture, checkpoint};
