'use strict';
const L = require('./lib.cjs');
function run(kind) {
  console.log('between 23:59:58 and midnight: ' + kind);
  const f = L.setup();
  try {
    const t = L.MIDNIGHT - 2000;
    L.interrupted(f, 'before', r => r.revoke(...L.revocation(f, 0, t)));
    L.log('held revocations right after the interruption', L.holds(f));
    if (kind === 'unrelated write') L.log('23:59:59 holder1 withdraws', L.show(L.attempt(() => f.records.edit(...f.edit(1, 1, 'WITHDRAW', t + 1000)))));
    if (kind === 'history read') L.log('23:59:59 history', L.show(L.attempt(() => f.records.history())));
    const r = L.attempt(() => f.records.closeDay(L.MIDNIGHT));
    L.log('cutoff', L.counts(r));
    const row = L.member(f, 0);
    L.log('held revocations', L.holds(f)); L.log('holder0 row', row);
    return {r, row};
  } finally { f.cleanup(); }
}
const none = run('nothing'), read = run('history read'), write = run('unrelated write');
const held = x => x.r.code === 'ERR_CUTOFF_WITHHELD' && x.row.revoked === 0;
L.verdict('claim 3', held(none) && write.r.ok && write.row.revoked === 1);
console.log('  addition: a history read alone ' + (held(read) ? 'does not complete' : 'completes') + ' the revocation');
