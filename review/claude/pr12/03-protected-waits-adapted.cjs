// Earlier finding 3: protected work waits for the lease check.
// Adapted from post-merge 03: a clock and an expires field. The claim is split
// in two: does a pair's own protected job wait, and do later pairs wait?
'use strict';
const {spawnSync} = require('node:child_process');
if (process.argv[2] === 'child') {
  const {dispatch} = require('./lib.cjs');
  const {writeSync} = require('node:fs');
  const hang = process.argv[3] === 'hang';
  let clock;
  dispatch([0, 1].map(n => ({runMs: n, covered: () => writeSync(1, 'covered' + n + ' '),
    protected() { clock = n; writeSync(1, 'protected' + n + ' '); }})), n => {
    writeSync(1, 'check' + n + ' ');
    if (hang) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); // never returns
    return {allowed: true, expires: 100};
  }, () => clock);
} else {
  const run = mode => spawnSync(process.execPath, [__filename, 'child', mode], {encoding: 'utf8', timeout: 4000});
  const normal = run('normal'), hung = run('hang');
  console.log('normal check:       ', normal.stdout);
  console.log('check never returns:', hung.stdout, '(killed after 4 s: ' + (hung.error?.code === 'ETIMEDOUT') + ')');
  console.log('own protected job waits:  ', !hung.stdout.includes('protected0'));
  console.log('later protected job waits:', !hung.stdout.includes('protected1'));
  verdictLater(hung.stdout);
}
function verdictLater(out) { require('./lib.cjs').verdict(!out.includes('protected0') || !out.includes('protected1')); }
