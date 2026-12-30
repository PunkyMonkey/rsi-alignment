// Claim: dispatch() trusts the job's runMs label, not a clock, and runs the
// protected job between the check and the covered job. A slow protected job can
// therefore let the covered job of the same pair start after lease expiry.
'use strict';
const {join} = require('node:path');
const root = join(__dirname, '../../../..');
const {DAY} = require(join(root, 'core/policy.cjs'));
const {provider} = require(join(root, 'reference/provider.cjs'));
const {fixture, START, checkpoint} = require(join(root, 'tests/support/fixtures.cjs'));
const {dispatch} = require(join(root, 'scripts/queue.cjs'));

function trial(readClock) {
  const f = fixture();
  let gate;
  try {
    f.populate();
    const start = START + 2 * DAY;
    const anchor = checkpoint(f.records.closeDay(START + DAY));
    f.records.closeDay(start);
    const path = join(f.dir, 'slow.sqlite');
    gate = provider(path, f.scope(), f.authority, anchor, f.witness(path));
    const expires = gate.check(start, f.packet(0, start)).expires;
    let clock = expires - 1000; // simulated wall clock, one second before expiry
    const starts = [];
    const job = (name, takes) => () => { starts.push([name, clock - expires]); clock += takes; };
    const pair = n => ({runMs: expires - 1000 + n, protected: job('protected' + n, 5000), covered: job('covered' + n, 0)});
    dispatch([pair(0), pair(1)], runMs => gate.check(readClock ? clock : runMs));
    return starts;
  } finally {
    try { gate?.close(); } finally { f.cleanup(); }
  }
}
const late = rows => rows.filter(([name, at]) => name.startsWith('covered') && at >= 0).map(([name]) => name);
const label = trial(false), real = trial(true);
console.log('check(runMs), start times relative to expiry in ms:', JSON.stringify(label));
console.log('check that reads the clock, same jobs:             ', JSON.stringify(real));
const ok = late(label).join() === 'covered0,covered1' && late(real).join() === 'covered0';
console.log(ok ? 'REPRODUCED' : 'NOT REPRODUCED');
process.exitCode = ok ? 0 : 1;
