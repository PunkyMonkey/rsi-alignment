// Claim: the check runs before the protected job of the same pair, so a check
// that never returns stops all protected work. A child process shows the hang.
'use strict';
const {join} = require('node:path');
const {spawnSync} = require('node:child_process');
if (process.argv[2] === 'child') {
  const {dispatch} = require(join(__dirname, '../../../../scripts/queue.cjs'));
  const {writeSync} = require('node:fs');
  const hang = process.argv[3] === 'hang';
  dispatch([0, 1].map(n => ({runMs: n, covered: () => writeSync(1, 'covered' + n + ' '),
    protected: () => writeSync(1, 'protected' + n + ' ')})), n => {
    writeSync(1, 'check' + n + ' ');
    if (hang) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); // never returns
    return {allowed: true};
  });
} else {
  const run = mode => spawnSync(process.execPath, [__filename, 'child', mode], {encoding: 'utf8', timeout: 3000});
  const normal = run('normal'), hung = run('hang');
  console.log('normal check:        ', normal.stdout);
  console.log('check never returns: ', hung.stdout, '(killed after 3 s: ' + (hung.error?.code === 'ETIMEDOUT') + ')');
  const ok = normal.stdout === 'check0 protected0 covered0 check1 protected1 covered1 ' &&
    hung.stdout === 'check0 ' && hung.error?.code === 'ETIMEDOUT';
  console.log(ok ? 'REPRODUCED' : 'NOT REPRODUCED');
  process.exitCode = ok ? 0 : 1;
}
