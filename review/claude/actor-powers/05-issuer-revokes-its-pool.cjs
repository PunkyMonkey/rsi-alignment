// An issuer that removes its own members shrinks the pool. The others' shares
// grow and can pass the cap, and one such day blocks every later decision.
'use strict';
const {script, START, DAY, revokeFor, credentialFor, count, signal, show, extra} = require('./run.cjs');
for (const n of [15,16]) script(`05 Issuer0 revokes ${n} of its own 17 members`, (f, say) => {
  f.populate(11);
  const r = f.records, first = r.closeDay(START+DAY), t = START+DAY;
  for (let k=0; k<n; k++) r.revoke(...revokeFor(f,6*k,t+1000));
  const second = r.closeDay(t+DAY); const s = signal(f,first,second.day);
  say('next count', count(second)); say('decision', show(s));
  // The next day the lost members are replaced through issuer0 with new tags.
  for (let k=0; k<n; k++) r.enroll(...credentialFor(extra('again'+k),f.issuers[0],t+DAY+1000));
  const third = r.closeDay(t+2*DAY), s3 = signal(f,first,third.day);
  say('a day later, balanced again', count(third)); say('decision', show(s3));
  return n === 15 ? [s.ok, s3.ok] : [!s.ok, !s3.ok, second.largest*5 > second.eligible, third.largest*5 <= third.eligible];
});
