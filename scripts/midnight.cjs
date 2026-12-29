// Four synthetic runs. Compare each interruption to the same accepted inputs
// without an interruption, including every public field and history link.
'use strict';
const assert = require('node:assert/strict');
const {fixture,START,checkpoint} = require('../tests/support/fixtures.cjs');
const {runWorker} = require('../tests/support/run-worker.cjs');
const {DAY} = require('../reference/proofs.cjs');
const {decision} = require('../reference/tally.cjs');

async function scenario(accepted,crash) {
  const f = fixture();
  try {
    const r = f.records;
    f.populate(12);
    const first = r.closeDay(START+DAY);
    const midnight = START+2*DAY;
    const request = f.edit(0,1,'WITHDRAW',midnight-2000);
    if (crash) {
      await assert.rejects(runWorker(f.roster, {
        kind:'edit', path:f.file, secret:f.secret.toString('base64'),
        witness:f.witnessConfig(f.file), request,
        interrupt:accepted ? 'afterWitness' : 'beforeWitness'
      }), {exitCode:accepted ? 73 : 72});
      assert.equal(r.withdrawalStatus(...f.status(0,1,midnight-1500)),accepted?'accepted':'pending');
    } else if (accepted) {
      assert.equal(r.edit(...request),2);
    }

    // A different holder can withdraw on either side of the cutoff.
    assert.equal(r.edit(...f.edit(1,1,'WITHDRAW',midnight-1000)),2);
    const second = r.closeDay(midnight);
    assert.deepEqual([second.eligible,second.cast,second.off],accepted?[100,18,10]:[100,19,11]);
    assert.equal(r.edit(...f.edit(2,1,'WITHDRAW',midnight+1)),2);
    if (!accepted) {
      // The old signature has expired. Retry the same intent with a new one.
      assert.throws(() => r.edit(request[0],request[1],midnight+61000),/edit window/);
      assert.equal(r.edit(...f.edit(0,1,'WITHDRAW',midnight+61000)),2);
    }
    assert.equal(r.withdrawalStatus(...f.status(0,1,midnight+62000)),'accepted');
    const third = r.closeDay(midnight+DAY);
    assert.deepEqual([third.eligible,third.cast,third.off],[100,17,9]);
    const rows = r.history();
    assert.deepEqual(rows,[first,second,third]);
    return {rows, result:decision(rows,checkpoint(first),third.day)};
  } finally { f.cleanup(); }
}

async function midnight(log = console.log) {
  log('MIDNIGHT DRILL   Four synthetic runs, 100 eligible members, UTC cutoffs');
  for (const accepted of [false,true]) {
    const control = await scenario(accepted,false);
    const actual = await scenario(accepted,true);
    assert.deepEqual(actual,control);
    log(accepted ? 'ACCEPTED   Reply lost, withdrawal recovered before cutoff, 10 of 18 OFF' :
      'PENDING   Previous choice counted at cutoff, 11 of 19 OFF, fresh retry accepted later');
  }
  log('NEXT DAY   Both cases retained 100 eligible, 9 of 17 OFF');
  log('PASS   Other withdrawals continued, both histories and decisions matched controls');
}
if (require.main === module) midnight().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
module.exports = {midnight};
