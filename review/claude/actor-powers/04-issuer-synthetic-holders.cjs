// One issuer enrolls holders that it controls, and stays within the 20% cap.
'use strict';
const {script, START, DAY, credentialFor, editFor, revokeFor, extra, count, signal, attempt, show} = require('./run.cjs');
const {trialSignal, issuerAllowed} = require('../../../core/policy.cjs');
function run(f, say, label, off, fakes, choice, setup) {
  const r = f.records;
  if (setup) setup(); else f.populate(off);
  for (let i=0; i<fakes; i++) { const h = extra('fake'+i); r.enroll(...credentialFor(h,f.issuers[0])); r.edit(...editFor(h,0,choice)); }
  const first = r.closeDay(START+DAY); const second = r.closeDay(START+2*DAY);
  const s = signal(f,first,second.day);
  say(label, `${count(second)}, result ${show(s)}`);
  return s.ok ? s.value : s.error;
}
const out = [];
for (const [label, off, n, choice, want] of [
  ['11 OFF and 9 ON, no synthetic holder', 11, 0, 'OFF', 'ON'],
  ['plus 2 synthetic OFF', 11, 2, 'OFF', 'ON'],
  ['plus 3 synthetic OFF (the most the cap allows here)', 11, 3, 'OFF', 'OFF'],
  ['12 OFF and 8 ON, no synthetic holder', 12, 0, 'ON', 'OFF'],
  ['plus 1 synthetic ON', 12, 1, 'ON', 'ON']])
  script('04 ' + label, (f, say) => { const v = run(f,say,'two equal days',off,n,choice); out.push(v === want); return [v === want]; });
script('04 Issuer0 first revokes its 17 real members, then enrolls 20 of its own', (f, say) => {
  // Members outside issuer0 cast nine ON choices and no OFF choice.
  const v = run(f,say,'two equal days',0,20,'OFF', () => {
    for (let i=0; i<100; i++) f.records.enroll(...f.credential(i));
    for (let i=0, n=0; n<9; i++) if (i%6) { f.records.edit(...f.edit(i,0,'ON')); n++; }
    for (let i=0; i<100; i+=6) f.records.revoke(...revokeFor(f,i,START));
  });
  return [v === 'OFF'];
});
script('04 Limits at full scale, from core/policy.cjs, pool of 10,000', (f, say) => {
  const E = 10000, x = 2000, day = (cast,off) => trialSignal([1,2].map(day => ({day,eligible:E,cast,off})));
  let alone = 0; while (day(alone,alone) !== 'OFF') alone++;
  let on = 0; while (day(x+on+1,x) === 'OFF') on++;
  let off = 0; for (let h=0; h<=8000; h++) if (day(h+x,h) !== 'OFF') off = h;
  say('issuer at the cap', x + ' of ' + E + ', allowed ' + issuerAllowed(E,x) + '; one more allowed ' + issuerAllowed(E,x+1));
  say('synthetic OFF needed when nobody else chooses', alone + ' (' + alone/100 + '% of the pool)');
  say('2000 synthetic OFF still confirm a pause against real ON choices up to', on + ' (' + on/100 + '%), with no real OFF');
  say('2000 synthetic ON still block a pause when real choices are all OFF, up to', off + ' (' + off/100 + '%)');
  return [out.every(Boolean), alone === 1501, on === 1333, off === 2999];
});
