// Neutral checks for the independent file adapter. Synthetic data only.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, writeFileSync, readdirSync, existsSync} = require('node:fs');
const {spawn, spawnSync} = require('node:child_process');
const {join, basename, dirname} = require('node:path');
const {DAY, digest} = require('../reference/proofs.cjs');
const {provider} = require('../review/claude/adapter/provider.cjs');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');

const FORMAT = 'independent-file-adapter-v1';
const tipOf = (stream, publicKey, generation, lease) => digest([FORMAT, stream, publicKey, generation,
  lease.scope, lease.day, lease.tip, lease.seen, lease.expires, lease.lastSlot, lease.phase]);

function openTrial(t) {
  const f = fixture();
  t.after(f.cleanup);
  f.populate();
  const initial = checkpoint(f.records.closeDay(START + DAY));
  const issuedAt = START + 2 * DAY;
  f.records.closeDay(issuedAt);
  const path = join(f.dir, 'adapter-hardening.state');
  const witness = f.witness(path);
  let holdAdvance = false;
  const connect = {
    ...witness,
    exchange(request) {
      if (holdAdvance && request.next !== null) throw new Error('trial witness offline');
      return witness.exchange(request);
    }
  };
  const gate = provider(path, f.scope(), f.authority, initial, connect);
  t.after(() => gate.close());
  const issued = gate.check(issuedAt, f.packet(0, issuedAt));
  assert.equal(issued.allowed, true);
  return {f, path, witness, gate, issued, issuedAt,
    hold() { holdAdvance = true; },
    release() { holdAdvance = false; }};
}

test('the latest observed time remains after an earlier proposal is accepted', t => {
  const trial = openTrial(t);
  const early = trial.issued.expires - 10;
  const late = trial.issued.expires;
  trial.hold();
  assert.throws(() => trial.gate.check(early), /offline/);
  assert.throws(() => trial.gate.check(late), /offline/);
  const intent = JSON.parse(readFileSync(trial.path + '.intent', 'utf8'));
  const proposals = Array.isArray(intent) ? intent : intent.proposals;
  assert.equal(proposals.length, 2);
  assert.equal(proposals[1].observed, late);

  const state = JSON.parse(readFileSync(trial.path, 'utf8'));
  const config = trial.f.witnessConfig(trial.path);
  trial.witness.exchange({
    publicKey: config.publicKey, stream: config.stream, nonce: 'b'.repeat(64),
    generation: state.generation,
    tip: tipOf(config.stream, config.publicKey, state.generation, state.lease),
    next: tipOf(config.stream, config.publicKey, proposals[0].generation, proposals[0].lease)
  });
  trial.release();
  trial.gate.close();

  const gate = provider(trial.path, trial.f.scope(), trial.f.authority, undefined, trial.witness);
  t.after(() => gate.close());
  assert.throws(() => gate.check(early + 5), /clock before interrupted check/);
  const kept = JSON.parse(readFileSync(trial.path + '.intent', 'utf8'));
  assert.equal(kept.observed, late);
  const expired = gate.check(late);
  assert.equal(expired.allowed, false);
  assert.equal(expired.state, 'expired');
  assert.equal(gate.check(early + 5).allowed, false);
});

test('an empty lock file stays in place and the check waits', t => {
  const trial = openTrial(t);
  const lock = trial.path + '.lock';
  writeFileSync(lock, '');
  const started = Date.now();
  assert.throws(() => trial.gate.check(trial.issuedAt + 1), error =>
    error.message === 'provider state is busy: ' + lock);
  assert.ok(Date.now() - started >= 4000);
  assert.equal(readFileSync(lock, 'utf8'), '');
});

test('two checks leave a stopped takeover lock in place and both fail closed', async t => {
  const trial = openTrial(t);
  const stopped = spawnSync(process.execPath, ['-e', '']);
  assert.equal(stopped.status, 0);
  const lock = trial.path + '.lock';
  const takeover = lock + '.takeover';
  writeFileSync(lock, String(stopped.pid));
  writeFileSync(takeover, String(stopped.pid));
  const script = join(trial.f.dir, 'takeover-check.cjs');
  writeFileSync(script, `
    const {provider} = require(${JSON.stringify(join(__dirname, '../review/claude/adapter/provider.cjs'))});
    const {connection} = require(${JSON.stringify(join(__dirname, 'support/witness.cjs'))});
    const {trust} = require(${JSON.stringify(join(__dirname, '../reference/proofs.cjs'))});
    const {loadKeyRevocations} = require(${JSON.stringify(join(__dirname, '../reference/registry.cjs'))});
    const {createPublicKey} = require('node:crypto');
    const task = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    const authority = trust(task.roster.map(entry => ({...entry, publicKey: createPublicKey(entry.publicKey)})), task.registryWitness);
    authority.remember(loadKeyRevocations(task.registry, connection(task.registryWitness)));
    const gate = provider(task.path, task.enrollment, authority, undefined, connection(task.witness));
    try { gate.check(task.now); process.exit(0); }
    catch (error) { console.error(error.message); process.exit(2); }
  `);
  const roster = trial.f.roster.map(({publicKey, ...entry}) => ({
    ...entry, publicKey: publicKey.export({type: 'spki', format: 'pem'})
  }));
  const payload = JSON.stringify({
    path: trial.path, enrollment: trial.f.scope(), roster,
    witness: trial.f.witnessConfig(trial.path), now: trial.issuedAt + 1,
    registry: trial.f.file, registryWitness: trial.f.witnessConfig(trial.f.file)
  });
  const run = () => new Promise(resolve => {
    const child = spawn(process.execPath, [script], {stdio: ['pipe', 'ignore', 'pipe']});
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('close', status => resolve({status, stderr}));
    child.stdin.end(payload);
  });
  const results = await Promise.all([run(), run()]);
  for (const result of results) {
    assert.equal(result.status, 2);
    assert.match(result.stderr, /provider takeover lock is stopped/);
    assert.match(result.stderr, new RegExp(takeover.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.equal(readFileSync(takeover, 'utf8'), String(stopped.pid));
  assert.equal(readFileSync(lock, 'utf8'), String(stopped.pid));
});

test('a lock left by a stopped process can be taken over', t => {
  const trial = openTrial(t);
  const stopped = spawnSync(process.execPath, ['-e', '']);
  assert.equal(stopped.status, 0);
  const lock = trial.path + '.lock';
  writeFileSync(lock, String(stopped.pid));
  const next = trial.gate.check(trial.issuedAt + 1);
  assert.equal(next.allowed, true);
  assert.equal(existsSync(lock), false);
  assert.equal(existsSync(lock + '.takeover'), false);
});

test('a takeover attempt leaves another writer\'s live lock untouched', t => {
  const trial = openTrial(t);
  const lock = trial.path + '.lock';
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], {stdio: 'ignore'});
  t.after(() => { try { child.kill(); } catch {} });
  writeFileSync(lock, String(child.pid));
  assert.throws(() => trial.gate.check(trial.issuedAt + 1), error =>
    error.message === 'provider state is busy: ' + lock);
  assert.equal(readFileSync(lock, 'utf8'), String(child.pid));
  assert.equal(existsSync(lock + '.takeover'), false);
});

test('release leaves a lock that no longer names this process', t => {
  const trial = openTrial(t);
  const lock = trial.path + '.lock';
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], {stdio: 'ignore'});
  t.after(() => { try { child.kill(); } catch {} });
  const witness = trial.f.witness(trial.path);
  trial.gate.close();
  const gate = provider(trial.path, trial.f.scope(), trial.f.authority, undefined, {
    ...witness,
    exchange(request) {
      writeFileSync(lock, String(child.pid));
      return witness.exchange(request);
    }
  });
  t.after(() => gate.close());
  const next = gate.check(trial.issuedAt + 1);
  assert.equal(next.allowed, true);
  assert.equal(readFileSync(lock, 'utf8'), String(child.pid));
});

test('a finished check leaves no shared temporary replacement file', t => {
  const trial = openTrial(t);
  const stateTmp = trial.path + '.tmp';
  const intentTmp = trial.path + '.intent.tmp';
  writeFileSync(stateTmp, 'keep-state');
  writeFileSync(intentTmp, 'keep-intent');
  const next = trial.gate.check(trial.issuedAt + 1);
  assert.equal(next.allowed, true);
  assert.equal(readFileSync(stateTmp, 'utf8'), 'keep-state');
  assert.equal(readFileSync(intentTmp, 'utf8'), 'keep-intent');
  const left = readdirSync(dirname(trial.path)).filter(name =>
    name.startsWith(basename(trial.path)) && name.endsWith('.tmp') &&
    name !== basename(stateTmp) && name !== basename(intentTmp));
  assert.deepEqual(left, []);
});
