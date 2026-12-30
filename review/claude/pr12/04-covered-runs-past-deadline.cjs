// Claim: only the start is bounded. A covered job that starts 1 ms before expiry
// can run for hours past it, is not told the deadline, and delays the next protected job.
'use strict';
const {dispatch, withLease, verdict} = require('./lib.cjs');
const HOUR = 3_600_000;
const out = withLease((gate, expires) => {
  let clock = expires - 1, args, end, next;
  dispatch([
    {protected() {}, covered(...a) { args = a.length; clock += 5 * HOUR; end = clock - expires; }},
    {protected() { next = clock - expires; }, covered() {}}
  ], now => gate.check(now), () => clock);
  return {argumentsGivenToCoveredJob: args, coveredEndedMsAfterExpiry: end, nextProtectedStartedMsAfterExpiry: next};
});
console.log(JSON.stringify(out));
verdict(out.coveredEndedMsAfterExpiry > 0 && out.argumentsGivenToCoveredJob === 0 && out.nextProtectedStartedMsAfterExpiry > 0);
