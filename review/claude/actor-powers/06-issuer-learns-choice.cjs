// The issuer revokes one member and compares two public totals.
'use strict';
const {script, START, DAY, revokeFor, count} = require('./run.cjs');
for (const [i, truth] of [[0,'OFF'],[12,'ON'],[24,'none']]) script('06 Issuer0 revokes holder' + i + ', whose choice is ' + truth, (f, say) => {
  f.populate(11);
  const a = f.records.closeDay(START+DAY);
  f.records.revoke(...revokeFor(f,i,START+DAY));
  const b = f.records.closeDay(START+2*DAY);
  const guess = a.cast === b.cast ? 'none' : a.off === b.off ? 'ON' : 'OFF';
  say('public day 1', count(a)); say('public day 2', count(b));
  say('read from the difference (nobody else changed)', guess);
  return [guess === truth];
});
