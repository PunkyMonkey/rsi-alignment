// Claim: the worker can see a time past expiry in its second reading, then start
// covered work in the next pair if the clock steps back. The provider's own rollback
// guard cannot help: the second reading is never sent to it or kept by the worker.
'use strict';
const {dispatch, withLease, verdict} = require('./lib.cjs');
function trial(readings) {
  return withLease((gate, expires) => {
    const seen = [], started = [], states = [];
    const now = () => { const t = expires + readings[seen.length]; seen.push(t - expires); return t; };
    let error = null;
    try {
      dispatch([0, 1].map(n => ({protected() {}, covered() { started.push(n); }})),
        t => { const r = gate.check(t); states.push(r.state); return r; }, now);
    } catch (e) { error = e.message; }
    return {clockMsFromExpiry: seen, providerStates: states, coveredStarted: started, error};
  });
}
const gap = trial([-10, 5, -5, -4]);
const sentToProvider = trial([-10, -9, -20, -19]);
const withinPair = trial([-10, -11, -9, -8]);
const forward = trial([-10, 1e9, 1e9, 1e9]);
console.log('past expiry on second reading, then back:', JSON.stringify(gap));
console.log('back before the provider\'s last reading:  ', JSON.stringify(sentToProvider));
console.log('back between the two readings of a pair: ', JSON.stringify(withinPair));
console.log('jump forwards between the two readings:  ', JSON.stringify(forward));
verdict(gap.clockMsFromExpiry[1] >= 0 && gap.coveredStarted.includes(1));
