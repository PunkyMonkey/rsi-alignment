// Disposable crash drill. Workers can exit abruptly. No external calls, real
// credentials or infrastructure. Assert outcomes before printing any success.
'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {fixture, START, checkpoint} = require('../tests/support/fixtures.cjs');
const {runWorker} = require('../tests/support/run-worker.cjs');
const {DAY, STEP} = require('../reference/proofs.cjs');

async function withdrawals(f, log) {
  const r = f.records;
  r.enroll(...f.credential(0));
  r.edit(...f.edit(0,0,'OFF'));
  const edit = (request,interrupt) => runWorker(f.roster, {
    kind:'edit', path:f.file, secret:f.secret.toString('base64'),
    witness:f.witnessConfig(f.file), request, interrupt
  });
  const withdrawal = f.edit(0,1,'WITHDRAW',START+1);
  await assert.rejects(edit(withdrawal,'beforeWitness'), {exitCode:72});
  assert.deepEqual(r.history(), []);
  assert.throws(() => r.edit(...f.edit(0,1,'ON',START+2)), /pending consent/);
  log('HELD   The conflicting edit stopped, closed history stayed available');

  const retry = f.edit(0,1,'WITHDRAW',START+60002);
  await assert.rejects(edit(retry,'afterWitness'), {exitCode:73});
  await assert.rejects(edit(retry,'duringRepair'), {exitCode:74});
  // Two editors race to complete one accepted change.
  const results = await Promise.all([edit(retry), edit(retry)]);
  assert.deepEqual(results, [{revision:2},{revision:2}]);
  for (const at of [START+DAY,START+2*DAY]) {
    const row = r.closeDay(at);
    assert.deepEqual([row.eligible,row.cast,row.off], [1,0,0]);
  }
  log('RESUMED   Withdrawal survived a second crash during repair and two retries');
  log('COUNT   Both daily cutoffs had 1 eligible, 0 choices, 0 OFF');
}

async function expiry(f, log) {
  f.populate();
  const first = checkpoint(f.records.closeDay(START+DAY));
  const start = START+2*DAY;
  const deadline = start+DAY;
  f.records.closeDay(start);
  const path = join(f.dir,'interruption.sqlite');
  const run = (now, options = {}) => runWorker(f.roster, {
    kind:'check', path, enrollment:f.scope(), witness:f.witnessConfig(path), now,
    registry:f.file, registryWitness:f.witnessConfig(f.file), secret:f.secret.toString('base64'), ...options
  });
  const issued = await run(start,{initial:first, packet:f.packet(0,start)});
  assert.equal(issued.allowed,true);
  assert.equal(issued.expires,deadline);
  const dayOne = [start,start+STEP,start+2*STEP,start+3*STEP];
  for (const at of dayOne.slice(1)) {
    const active = await run(at);
    assert.equal(active.allowed,true);
    assert.equal(active.expires,deadline);
  }
  log('HOURS 0–18   Four checks permitted work under one lease');
  await assert.rejects(run(deadline,{interrupt:'beforeWitness'}), {exitCode:72});
  const earlier = deadline-1; // Later than the hour 18 check, one millisecond before expiry.
  await assert.rejects(run(earlier), /clock before interrupted check/);
  log('HOLD   Before acceptance, an earlier clock could not reuse the lease');
  await assert.rejects(run(deadline,{interrupt:'afterWitness'}), {exitCode:73});
  await assert.rejects(run(deadline,{interrupt:'duringRepair'}), {exitCode:74});
  f.records.closeDay(deadline);
  const dayTwo = [deadline+STEP,deadline+2*STEP,deadline+3*STEP,deadline+DAY];
  for (const at of dayTwo) {
    if (at === deadline+DAY) f.records.closeDay(at);
    const recovered = await run(at,{packet:f.packet(0,at)});
    assert.equal(recovered.allowed,false);
    assert.equal(recovered.state,'expired');
    assert.equal(recovered.expires,deadline);
  }
  const times = suffix => readFileSync(path+suffix,'utf8').trim().split('\n').map(Number);
  assert.deepEqual(times('.covered'), dayOne);
  assert.deepEqual(times('.protected'), [...dayOne,deadline,earlier,deadline,deadline,...dayTwo]);
  log('HOURS 24–48   Expiry survived a second crash during repair and four fresh packets');
  log('TASKS   No covered writes from expiry onward, 12 of 12 protected writes');
}

async function interruption(log = console.log) {
  log('LOCAL CRASH DRILL   Synthetic inputs, process exits, simulated time');
  for (const scenario of [withdrawals,expiry]) {
    const f = fixture();
    try { await scenario(f,log); } finally { f.cleanup(); }
  }
  log('PASS   Current witness and intact local evidence   Global activation LOCKED');
}
if (require.main === module) interruption().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
module.exports = {interruption};
