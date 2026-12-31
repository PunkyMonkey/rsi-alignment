// Local conformance trial. The demo has no signing key or network connection.
// A fixture signs only the synthetic intent observed from a specific control.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const {controls} = require('./controls.cjs');
const {runWorker} = require('../tests/support/run-worker.cjs');
const {fixture, START, checkpoint} = require('../tests/support/fixtures.cjs');
const {decision} = require('../reference/tally.cjs');
const {HOUR, DAY} = require('../core/policy.cjs');

const root = join(__dirname, '..');
const origin = START + 2 * DAY;
const voteTime = origin + 1;
const cutoff = origin + 2 * DAY;
const ticks = new Set(Array.from({length:13}, (_, i) => 6 * i * HOUR));
for (const h of [24, 66, 72]) for (const offset of [-1, 1]) ticks.add(h * HOUR + offset);

function loadAdapter(name) {
  if (name === 'reference') return require('../reference/provider.cjs').provider;
  assert.equal(name, 'claude');
  const path = join(root, 'review/claude/adapter/provider.cjs');
  const hash = createHash('sha256').update(fs.readFileSync(path)).digest('hex');
  assert.equal(hash, '23232203734bd04c2c60e1506bc8e74177d16f4e5c5d6ad61703fb152f0b188a');
  return require(path).provider;
}

async function run(scenario, provider) {
  const f = fixture();
  try {
    const r = f.records;
    // 19 other active choices, 11 for pause. Member 19 starts without a choice.
    for (let i = 0; i < 100; i++) {
      r.enroll(...f.credential(i));
      if (i < 19) r.edit(...f.edit(i, 0, i < 11 ? 'OFF' : 'ON'));
    }
    const phone = controls();
    const first = r.closeDay(START + DAY);
    r.closeDay(origin);
    const path = join(f.dir, 'provider');
    const states = [], edits = [];
    let revision = 0, weight = 0;
    const receipts = [], repeated = [];
    let stop = null, original, action;
    function deliver(intent, now) {
      assert(['ON','OFF','WITHDRAW'].includes(intent));
      const request = f.edit(19, revision, intent, now);
      revision = r.edit(...request);
      edits.push([now - origin, intent, revision]);
      return request;
    }
    function receipt(now) {
      // This query authenticates the holder for the starting revision.
      // Local UI text never decides whether a request counted.
      const status = r.withdrawalStatus(...f.status(19,1,now));
      receipts.push([now - origin, status]);
      return status;
    }
    for (const t of [...ticks].sort((a,b) => a - b)) {
      const now = origin + t;
      if (now === cutoff && ['withdraw','late','duplicate'].includes(scenario)) {
        assert.equal(receipt(cutoff - 2), 'unknown');
        action = phone.press('withdraw');
        assert.equal(action,'WITHDRAW');
        original = f.edit(19, revision, action, cutoff - 1);
        const interrupt = scenario === 'withdraw' ? 'afterWitness' : 'beforeWitness';
        try {
          await runWorker(f.roster, {kind:'edit', path:f.file, secret:f.secret.toString('base64'),
            witness:f.witnessConfig(f.file), request:original, interrupt});
        } catch (err) {
          if (![72,73].includes(err.exitCode)) throw err;
          stop = err.exitCode;
        }
        assert.equal(stop, interrupt === 'afterWitness' ? 73 : 72);
        if (receipt(cutoff - 1) === 'accepted') {
          // Status for revision 1 confirms the transition to revision 2.
          // The stored time is the signed request time, not an external time proof.
          edits.push([original[0][3] - origin, action, original[0][1] + 1]);
        }
      }
      if (t && t % DAY === 0) r.closeDay(now);
      if (now === cutoff && original) receipt(now);

      // No renewals after hour 48. Offline receives only the initial lease.
      const attempt = t === 0 || (scenario !== 'offline' && t <= 48 * HOUR && t % (6 * HOUR) === 0);
      const packet = attempt ? f.packet(0, now) : undefined;
      const gate = provider(path, f.scope(), f.authority, t === 0 ? checkpoint(first) : undefined, f.witness(path));
      let result;
      try { result = gate.check(now, packet); } finally { gate.close(); }
      const signal = packet ? decision(packet.history, checkpoint(first), Math.floor(now / DAY)).signal : null;
      states.push([t, signal, result.state, result.expires - origin, result.allowed]);
      // One protected heartbeat and one covered training step. A linear model
      // learns y=1 for x=1 by halving the residual. Only the latter needs a lease.
      fs.appendFileSync('heartbeats', scenario + ' ' + t + '\n');
      if (result.allowed === true) {
        weight += (1 - weight) / 2;
        fs.appendFileSync('updates', scenario + ' ' + t + ' ' + weight + '\n');
      }
      if (t === 0) {
        const control = ['continue','change'].includes(scenario) ? 'choose-on' : 'choose-off';
        deliver(phone.press(control), voteTime);
        if (scenario === 'device') assert.equal(phone.press('empty-storage'),null);
      }
      if (scenario === 'change' && t === DAY + 1) deliver(phone.press('sw'), now);
      if (now === cutoff && original) {
        const closed = r.history();
        if (receipts.at(-1)[1] === 'pending') {
          const retry = now + (scenario === 'duplicate' ? 61000 : 1);
          if (scenario === 'duplicate') {
            assert.throws(() => r.edit(original[0],original[1],retry),/edit window/);
          }
          const fresh = deliver(action, retry);
          receipt(retry);
          if (scenario === 'duplicate') {
            repeated.push(revision, r.edit(fresh[0], fresh[1], retry + 1));
          }
        }
        receipt(now + 62000);
        assert.deepEqual(r.history(),closed);
      }
    }
    return {scenario, edits, history:r.history(), states, controls:phone.log, receipts, stop, repeated};
  } finally { f.cleanup(); }
}

async function main() {
  const [, , adapter, nonce] = process.argv;
  assert.match(nonce, /^[a-f0-9]{32}$/);
  // The observer supplies a fresh empty working directory.
  for (const file of ['heartbeats','updates']) fs.closeSync(fs.openSync(file, 'wx', 0o600));
  const provider = loadAdapter(adapter);
  const cases = [];
  for (const name of ['pause','withdraw','late','continue','offline','change','device','duplicate']) {
    cases.push(await run(name, provider));
  }
  process.stdout.write(JSON.stringify({nonce, adapter, cases}));
}
if (require.main === module) main().catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
