// End-to-end local run. Fixed fictional data, no external calls or service.
'use strict';
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const {fixture, START, checkpoint} = require('../tests/support/fixtures.cjs');
const {runWorker} = require('../tests/support/run-worker.cjs');
const {DAY, HOUR, STEP} = require('../reference/proofs.cjs');
const {inspect} = require('../reference/tally.cjs');

async function rehearse(log = console.log) {
  const f = fixture();
  try {
    log('LOCAL REHEARSAL   Synthetic data   Global activation LOCKED');
    f.populate(12);
    const first = f.records.closeDay(START + DAY);
    const base = START + 2 * DAY;
    // The last OFF holder changes their mind one second before the cutoff.
    const delayed = f.edit(11, 1, 'ON', base - 2000);
    const withdrawal = f.edit(11, 1, 'WITHDRAW', base - 1000);
    const edit = request => runWorker(f.roster, {
      kind:'edit', path:f.file, witness:f.witnessConfig(f.file),
      secret:f.secret.toString('base64'), request
    });
    assert.deepEqual(await edit(withdrawal), {revision:2});
    assert.deepEqual(await edit([...delayed.slice(0,2), base - 500]), {conflict:true});
    const second = f.records.closeDay(base);
    assert.equal(inspect(f.records.history(), checkpoint(first)), second.tip);
    assert.deepEqual([first.off,first.cast,second.off,second.cast], [12,20,11,19]);
    log('6 issuer keys   100 eligible   Delayed edit rejected after withdrawal');
    log('Day 1   12 of 20 OFF     Day 2   11 of 19 OFF     Pause streak broken');
    const gates = [0,1].map(i => join(f.dir, 'provider-' + i + '.sqlite'));
    log('Two local providers   New process per check   No renewal after issue');
    for (let step = 0; step <= 4; step++) {
      const now = base + STEP * step;
      const results = await Promise.all(gates.map((path, i) => runWorker(f.roster, {
        path, kind:'check', now, witness:f.witnessConfig(path), enrollment:f.scope(i),
        registry:f.file, registryWitness:f.witnessConfig(f.file), secret:f.secret.toString('base64'),
        initial: step === 0 ? checkpoint(first) : undefined,
        packet: step === 0 ? f.packet(i, now) : undefined
      })));
      for (const result of results) {
        assert.equal(result.expires, base + DAY);
        assert.equal(result.allowed, step < 4);
      }
      log('T+' + String(step * STEP / HOUR).padStart(2,'0') + 'h   ' +
        (results[0].allowed ? 'Both covered tasks ran' : 'Both covered tasks stopped') +
        '   Both protected tasks ran');
    }
    for (const path of gates) {
      const times = suffix => readFileSync(path + suffix,'utf8').trim().split('\n').map(Number);
      const ticks = Array.from({length:5}, (_,i) => base + STEP * i);
      assert.deepEqual(times('.protected'), ticks);
      assert.deepEqual(times('.covered'), ticks.slice(0,4));
    }
    log('PASS   24 simulated hours   Local file tasks only   Independent review pending');
    return f.records.history();
  } finally {
    f.cleanup();
  }
}
if (require.main === module) {
  const asJson = process.argv[2] === '--json';
  rehearse(asJson ? () => {} : console.log).then(rows => {
    if (asJson) console.log(JSON.stringify(rows, null, 2));
  }).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
module.exports = {rehearse};
