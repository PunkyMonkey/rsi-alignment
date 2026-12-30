'use strict';
const L = require('./lib.cjs');
function run(withdraws, issuerRetries = false) {
  console.log(`holder0 ${withdraws ? 'withdraws' : 'does not withdraw'}${issuerRetries ? ', issuer signs again before midnight' : ''}`);
  const f = L.setup();
  try {
    const t = L.MIDNIGHT - 5000;
    L.log('23:59:55 revocation of holder0', L.show(L.interrupted(f, 'before', r => r.revoke(...L.revocation(f, 0, t)))));
    if (withdraws) L.log('23:59:56 holder0 withdraws', L.show(L.attempt(() => f.records.edit(...f.edit(0, 1, 'WITHDRAW', t + 1000)))));
    L.log('stored proof', L.proofs(f)); L.log('holder0 row', L.member(f, 0));
    if (issuerRetries) L.log('23:59:57 issuer sends the same revocation', L.show(L.attempt(() => f.records.revoke(...L.revocation(f, 0, t + 2000)))));
    L.log('23:59:58 holder1 (unrelated) withdraws', L.show(L.attempt(() => f.records.edit(...f.edit(1, 1, 'WITHDRAW', t + 3000)))));
    L.log('23:59:59 holder2 (unrelated) edits to OFF', L.show(L.attempt(() => f.records.edit(...f.edit(2, 1, 'OFF', t + 4000)))));
    const row = L.member(f, 0);
    L.log('holder0 row', row); L.log('held revocations', L.holds(f));
    const days = [];
    for (let d = 1; d <= 3; d++) {
      const r = L.attempt(() => f.records.closeDay(L.START + d * L.DAY));
      days.push(r); L.log('cutoff ' + d, L.counts(r));
      if (d === 1 && withdraws && !issuerRetries)
        L.log('issuer sends the revocation again after cutoff 1', L.show(L.attempt(() => f.records.revoke(...L.revocation(f, 0, L.MIDNIGHT + 1000)))));
    }
    return {row, days};
  } finally { f.cleanup(); }
}
const block = run(true), control = run(false), again = run(true, true);
const none = r => r.days.every(d => !d.ok && d.code === 'ERR_CUTOFF_WITHHELD');
L.verdict('claim 2', block.row.revoked === 0 && none(block) && control.row.revoked === 1 && control.days.every(d => d.ok));
console.log('  addition: a fresh signed revocation from the issuer before midnight ' + (again.days.every(d => d.ok) ? 'avoids' : 'does not avoid') + ' the block');
