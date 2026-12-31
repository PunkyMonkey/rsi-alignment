// One command for the synthetic loop. Exits non-zero if any step fails.
'use strict';
const assert = require('node:assert/strict');
const {DAY, HOUR, STEP} = require('./reference/proofs.cjs');
const {open} = require('./protocol.cjs');

function run(log = console.log) {
  const session = open();
  try {
    log('END TO END   Synthetic data   Global activation LOCKED');
    const start = session.start;
    for (let i = 0; i < 20; i++) session.choose(i, i < 8 ? 'OFF' : 'ON', start);
    log('Choices   100 enrolled   20 cast   8 OFF');

    const first = session.count(start + DAY);
    const second = session.count(start + 2 * DAY);
    assert.deepEqual([first.eligible, first.cast, first.off], [100, 20, 8]);
    assert.deepEqual([second.eligible, second.cast, second.off], [100, 20, 8]);
    log('Day ' + first.day + '   ' + first.off + ' of ' + first.cast + ' OFF');
    log('Day ' + second.day + '   ' + second.off + ' of ' + second.cast + ' OFF');

    const base = start + 2 * DAY;
    const issued = session.beginLease(base);
    assert.equal(issued.allowed, true);
    assert.equal(issued.expires, base + DAY);
    log('Lease   covered work allowed until T+24h');

    let lastStep = -1;
    let lastCovered = true;
    let lastProtected = false;
    for (let step = 0; step <= 4; step++) {
      const now = base + STEP * step;
      const result = step === 0 ? issued : session.check(now);
      assert.equal(result.protected, true);
      assert.equal(result.covered, step < 4);
      assert.equal(result.expires, base + DAY);
      lastStep = step;
      lastCovered = result.covered;
      lastProtected = result.protected;
      log('T+' + String(step * STEP / HOUR).padStart(2, '0') + 'h   ' +
        (result.covered ? 'covered ran' : 'covered stopped') + '   ' +
        (result.protected ? 'protected ran' : 'protected missing'));
    }
    assert.equal(lastStep, 4);
    assert.equal(lastCovered, false);
    assert.equal(lastProtected, true);
    const ticks = Array.from({length: 5}, (_, i) => base + STEP * i);
    const work = session.recorded();
    assert.deepEqual(work.protected, ticks);
    assert.deepEqual(work.covered, ticks.slice(0, 4));

    session.count(start + 3 * DAY);
    const revision = session.choose(8, 'WITHDRAW', start + 3 * DAY);
    assert.equal(revision, 2);
    const after = session.count(start + 4 * DAY);
    assert.deepEqual([after.eligible, after.cast, after.off], [100, 19, 8]);
    log('Withdrawal   one choice removed   Day ' + after.day + '   ' +
      after.off + ' of ' + after.cast + ' OFF');
    log('PASS   choices, count, lease, stop, withdrawal');
  } finally {
    session.close();
  }
}

if (require.main === module) {
  try { run(); }
  catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = {run};
