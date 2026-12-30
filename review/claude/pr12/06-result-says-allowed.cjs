// Claim: when the second clock reading stops a covered job, the returned record still
// says allowed: true and nothing says that the job did not start.
'use strict';
const {dispatch, withLease, verdict} = require('./lib.cjs');
const out = withLease((gate, expires) => {
  let clock = expires - 1, started = false;
  const [row] = dispatch([{protected() {}, covered() { started = true; }}],
    now => { const r = gate.check(now); clock = expires; return r; }, () => clock);
  return {started, resultAllowed: row.result.allowed, recordFields: Object.keys(row)};
});
console.log(JSON.stringify(out));
verdict(!out.started && out.resultAllowed === true);
