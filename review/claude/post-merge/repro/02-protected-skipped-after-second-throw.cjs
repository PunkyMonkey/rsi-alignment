// Claim: if two protected jobs throw, or the check throws and then one protected
// job throws, dispatch() stops and later protected jobs are not run.
'use strict';
const {join} = require('node:path');
const {dispatch} = require(join(__dirname, '../../../../scripts/queue.cjs'));
function trial(checkFailsAt, badJobs) {
  const ran = [];
  const queue = [0, 1, 2, 3].map(n => ({runMs: n, covered() { ran.push('covered' + n); },
    protected() { if (badJobs.includes(n)) throw new Error('protected' + n + ' failed'); ran.push('protected' + n); }}));
  let error = 'none';
  try {
    dispatch(queue, n => { if (n === checkFailsAt) throw new Error('witness unavailable'); return {allowed: true}; });
  } catch (e) { error = e.message; }
  return {ran, error, leftInQueue: queue.length};
}
const one = trial(-1, [0]), two = trial(-1, [0, 1]), check = trial(0, [1]);
console.log('one protected job throws:       ', JSON.stringify(one));
console.log('two protected jobs throw:       ', JSON.stringify(two));
console.log('check throws, then one job does:', JSON.stringify(check));
const ok = one.ran.join() === 'protected1,protected2,protected3' &&
  two.ran.length === 0 && two.leftInQueue === 2 &&
  check.ran.join() === 'protected0' && check.leftInQueue === 2 && check.error === 'protected1 failed';
console.log(ok ? 'REPRODUCED' : 'NOT REPRODUCED');
process.exitCode = ok ? 0 : 1;
