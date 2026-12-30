// Earlier finding 1: a covered job can start after the lease has expired.
// Adapted from post-merge 01: dispatch() now receives the simulated clock.
// Without it dispatch() reads the computer's clock and the test proves nothing.
'use strict';
const {dispatch, withLease, verdict} = require('./lib.cjs');
function trial(protectedTakes, checkTakes) {
  return withLease((gate, expires) => {
    let clock = expires - 1000;
    const starts = [];
    const job = (name, takes) => () => { starts.push([name, clock - expires]); clock += takes; };
    const pair = n => ({runMs: clock + n, protected: job('protected' + n, protectedTakes), covered: job('covered' + n, 0)});
    dispatch([pair(0), pair(1)], () => { const r = gate.check(clock); clock += checkTakes; return r; }, () => clock);
    return starts;
  });
}
const slowJob = trial(5000, 0), slowCheck = trial(0, 5000), control = trial(0, 0);
console.log('protected job takes 5 s, starts in ms from expiry:', JSON.stringify(slowJob));
console.log('provider check takes 5 s:                         ', JSON.stringify(slowCheck));
console.log('control, nothing is slow:                         ', JSON.stringify(control));
const covered = rows => rows.filter(([n]) => n.startsWith('covered'));
if (covered(control).length !== 2) throw new Error('control failed: covered work should run inside the lease');
verdict([...covered(slowJob), ...covered(slowCheck)].some(([, at]) => at >= 0));
