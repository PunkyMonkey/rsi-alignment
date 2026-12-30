// A revocation that fails while the registry cannot even store it.
'use strict';
const L = require('./lib.cjs');
function run(name, act) {
  console.log(name);
  const f = L.setup(['OFF','OFF','OFF']);
  try {
    act(f, L.MIDNIGHT - 5000);
    L.log('held revocations before the cutoff', L.holds(f));
    const r = L.attempt(() => f.records.closeDay(L.MIDNIGHT));
    L.log('cutoff', L.counts(r));
    L.log('holder0', L.member(f, 0)); L.log('holder1', L.member(f, 1));
    const known = L.sql(f.file, db => db.prepare('SELECT known,uncertain FROM withheld_days').get());
    if (known) L.log('withheld_days', {known:JSON.parse(known.known), uncertainMembers:JSON.parse(known.uncertain).length});
    return {r, known};
  } finally { f.cleanup(); }
}
const revoke = (f, i, mode, t) => {
  const r = L.interrupted(f, mode, c => c.revoke(...L.revocation(f, i, t)));
  L.log(`issuer${i} revokes holder${i}, mode ${mode}`, L.show(r));
  return r;
};
const a = run('A. The witness is completely unreachable for one revocation, then returns.', (f, t) => { revoke(f, 0, 'down', t); });
const b = run('B. Two revocations during one outage that loses only advances. An unrelated write follows.', (f, t) => {
  revoke(f, 0, 'before', t); revoke(f, 1, 'before', t + 1000);
  L.log('holder2 withdraws', L.show(L.attempt(() => f.records.edit(...f.edit(2, 1, 'WITHDRAW', t + 3000)))));
});
const c = run('C. The same two revocations, nothing written afterwards.', (f, t) => { revoke(f, 0, 'before', t); revoke(f, 1, 'before', t + 1000); });
L.verdict('A: a member whose signed revocation failed before midnight is counted, with no withholding', a.r.ok && a.r.value.eligible === 6);
L.verdict('B: the second member is counted in a published total', b.r.ok && b.r.value.eligible === 5);
L.verdict('C: withheld for holder0 only, holder1 stays among the known members', !c.r.ok && JSON.parse(c.known.uncertain).length === 1);
