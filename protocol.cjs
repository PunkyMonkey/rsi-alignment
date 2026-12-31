// Public entry point for the local synthetic loop. No policy lives here.
'use strict';
const {generateKeyPairSync, randomBytes} = require('node:crypto');
const {appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join, resolve} = require('node:path');
const {DAY, STEP, keyId, signAs, trust} = require('./reference/proofs.cjs');
const {registry, loadKeyRevocations} = require('./reference/registry.cjs');
const {provider, leaseFields} = require('./reference/provider.cjs');
const {decision} = require('./reference/tally.cjs');
const {provision, respond} = require('./reference/witness.cjs');

const START = Date.UTC(2027, 0, 1);

function key(id, role) {
  return {id, role, ...generateKeyPairSync('ed25519'), from: 0,
    until: Date.UTC(2050, 0, 1), human: role === 'council'};
}

function times(path) {
  if (!existsSync(path)) return [];
  const text = readFileSync(path, 'utf8').trim();
  return text ? text.split('\n').map(Number) : [];
}

function open(start = START) {
  let dir;
  let witnessDir;
  let records;
  let secret;
  let closed = false;
  const discard = () => {
    try { records?.close(); } catch {}
    try { secret?.fill(0); } catch {}
    if (dir) rmSync(dir, {recursive: true, force: true});
    if (witnessDir) rmSync(witnessDir, {recursive: true, force: true});
  };
  try {
    dir = mkdtempSync(join(tmpdir(), 'rsi-protocol-'));
    witnessDir = mkdtempSync(join(tmpdir(), 'rsi-protocol-witness-'));
    const configs = new Map();
    function witness(path) {
      const client = resolve(path);
      if (!configs.has(client)) {
        const stream = randomBytes(32).toString('hex');
        const file = join(witnessDir, stream + '.sqlite');
        configs.set(client, Object.freeze({file, publicKey: provision(file), stream}));
      }
      const pinned = configs.get(client);
      return {stream: pinned.stream, publicKey: pinned.publicKey,
        exchange: request => respond(pinned.file, request)};
    }
    const team = (role, n) => Array.from({length: n}, (_, i) => key(role + i, role));
    const issuers = team('issuer', 6), council = team('council', 12);
    const labs = team('lab', 2), providers = team('provider', 2);
    const auditors = team('auditor', 2), evaluator = key('eval', 'evaluator');
    const holders = team('holder', 100);
    const roster = [...issuers, ...council, ...labs, ...providers, ...auditors, evaluator]
      .map(({privateKey, ...entry}) => entry);
    const file = join(dir, 'registry.sqlite');
    const authority = trust(roster, witness(file));
    secret = randomBytes(32);
    records = registry(file, authority, secret, start, witness(file));
    const revisions = new Array(holders.length).fill(null);
    const enrollment = {provider: providers[0].id, lab: labs[0].id,
      capacity: 'highest', release: 'demo', revision: 'v1'};
    const gatePath = join(dir, 'provider.sqlite');
    let gate = null;
    let anchor = null;

    function holder(person) {
      const row = holders[person];
      if (!row) throw new Error('unknown person');
      return row;
    }

    function enrollAll(now) {
      for (let i = 0; i < holders.length; i++) {
        const person = holders[i];
        const issuer = issuers[i % issuers.length];
        const fields = [person.id, keyId(person.publicKey), 1, now, now + 90 * DAY];
        records.enroll(fields, signAs(issuer, 'credential', fields),
          signAs(person, 'accept', [issuer.id, ...fields]), now);
        revisions[i] = 0;
      }
    }

    function choose(person, action, now) {
      const row = holder(person);
      if (revisions[person] === null) throw new Error('not enrolled');
      const fields = [row.id, revisions[person], action, now, now + 60000];
      revisions[person] = records.edit(fields, signAs(row, 'edit', fields), now);
      return revisions[person];
    }

    function count(now) {
      return records.closeDay(now);
    }

    function history() {
      return records.history();
    }

    function packet(now) {
      const rows = history();
      const result = decision(rows, anchor, Math.floor(now / DAY));
      const fields = leaseFields(enrollment, result, Math.floor(now / STEP) * STEP);
      const quorum = council.slice(0, 8).map(k => signAs(k, 'trial-window', fields));
      if (result.signal === 'OFF') return {history: rows, quorum};
      return {history: rows, quorum,
        lab: signAs(labs[0], 'release', fields),
        provider: signAs(providers[0], 'enrolled', fields),
        evaluator: signAs(evaluator, 'pass-no-hold', fields),
        auditor: signAs(auditors[0], 'inspection-pass', fields)};
    }

    function recorded() {
      return {protected: times(gatePath + '.protected'), covered: times(gatePath + '.covered')};
    }

    function observe(now, result) {
      // Two fixed local file writes stand in for a protected and a covered task.
      appendFileSync(gatePath + '.protected', now + '\n');
      if (result.allowed) appendFileSync(gatePath + '.covered', now + '\n');
      const work = recorded();
      return {allowed: result.allowed, expires: result.expires, state: result.state,
        covered: work.covered[work.covered.length - 1] === now,
        protected: work.protected[work.protected.length - 1] === now};
    }

    function beginLease(now) {
      const rows = history();
      anchor = {day: rows[0].day, tip: rows[0].tip};
      const gateTrust = trust(roster, witness(file));
      gateTrust.remember(loadKeyRevocations(file, witness(file)));
      gate = provider(gatePath, enrollment, gateTrust, anchor, witness(gatePath));
      return observe(now, gate.check(now, packet(now)));
    }

    function check(now) {
      if (!gate) throw new Error('lease not started');
      return observe(now, gate.check(now));
    }

    function renew(now) {
      if (closed) throw new Error('session closed');
      if (!gate) throw new Error('lease not started');
      const rows = history();
      const evidence = rows.length >= 2 && rows[rows.length - 1].day === Math.floor(now / DAY)
        ? packet(now) : undefined;
      return observe(now, gate.check(now, evidence));
    }

    function reopen() {
      if (closed) throw new Error('session closed');
      if (!gate) throw new Error('lease not started');
      gate.close();
      gate = null;
      const gateTrust = trust(roster, witness(file));
      gateTrust.remember(loadKeyRevocations(file, witness(file)));
      gate = provider(gatePath, enrollment, gateTrust, undefined, witness(gatePath));
    }

    function withdrawalStatus(person, revision, now) {
      if (closed) throw new Error('session closed');
      const row = holder(person);
      if (revisions[person] === null) throw new Error('not enrolled');
      const fields = [row.id, revision, now, now + 60000];
      return records.withdrawalStatus(fields, signAs(row, 'withdrawal-status', fields), now);
    }

    function close() {
      if (closed) return;
      closed = true;
      if (gate) gate.close();
      records.close();
      secret.fill(0);
      rmSync(dir, {recursive: true, force: true});
      rmSync(witnessDir, {recursive: true, force: true});
    }

    enrollAll(start);
    return {start, choose, withdrawalStatus, count, beginLease, renew, check, reopen, history, recorded, close};
  } catch (error) {
    discard();
    throw error;
  }
}

module.exports = {START, open};
