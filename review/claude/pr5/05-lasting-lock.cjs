'use strict';
const L = require('./lib.cjs');
const {fixture} = require((process.env.RSI_TREE ?? '../../..') + '/tests/support/fixtures.cjs');
const HOUR = 3600000;
// holder0's credential ends at 12:00 on the first day, before any cutoff.
function run(revoked) {
  console.log(revoked ? 'holder0 has a held revocation' : 'control, no revocation');
  const f = fixture();
  try {
    f.records.enroll(...f.credential(0, undefined, 1, L.START, L.START + 12 * HOUR));
    for (let i = 1; i < 6; i++) f.records.enroll(...f.credential(i));
    f.records.edit(...f.edit(0, 0, 'OFF'));
    if (revoked) {
      L.interrupted(f, 'before', r => r.revoke(...L.revocation(f, 0, L.START + 1000)));
      L.attempt(() => f.records.edit(...f.edit(0, 1, 'WITHDRAW', L.START + 2000))); // keeps the revocation from completing
    }
    const rev = revoked ? 2 : 1;
    const first = L.attempt(() => f.records.closeDay(L.MIDNIGHT));
    L.log('cutoff 1, credential already expired', L.counts(first));
    const later = L.MIDNIGHT + 30 * L.DAY;
    for (let d = 2; d <= 31; d++) f.records.closeDay(L.START + d * L.DAY);
    L.log('30 days later', 'every cutoff was published');
    const renew = L.attempt(() => f.records.enroll(...f.credential(0, undefined, 2, later)));
    L.log('holder0 renews with serial 2', L.show(renew));
    const on = L.attempt(() => f.records.edit(...f.edit(0, renew.ok ? rev + 1 : rev, 'ON', later)));
    L.log('holder0 edits to ON', L.show(on));
    const inProof = L.proofs(f), inMembers = L.member(f, 0);
    L.log('revocation_proofs', inProof); L.log('members', inMembers);
    if (revoked) {
      const other = L.interrupted(f, 'ok', r => r.enroll(...f.credential(0, f.issuers[1], 1, later)));
      L.log('another issuer enrolls the same tag', L.show(other));
      const settle = L.attempt(() => f.records.revoke(...L.revocation(f, 0, later + 1000)));
      L.log('original issuer signs the old revocation again', L.show(settle));
      L.log('revocation_proofs afterwards', L.proofs(f)); L.log('held revocations afterwards', L.holds(f));
      L.log('holder0 renews after that', L.show(L.attempt(() => f.records.enroll(...f.credential(0, undefined, 2, later + 2000)))));
      const bytes = L.sql(f.file, db => Buffer.from(db.prepare('SELECT patch FROM held_revocations').get().patch));
      L.log('resolved hold still contains the tag in its patch column', bytes.includes('holder0'));
    }
    return {first, renew, on, inProof, inMembers};
  } finally { f.cleanup(); }
}
const locked = run(true), control = run(false);
L.verdict('claim 5, the lock outlasts validUntil', !locked.renew.ok && /pending revocation/.test(locked.renew.error) && !locked.on.ok && control.renew.ok && control.on.ok);
L.verdict('claim 5, clear tag in revocation_proofs', locked.inProof[0]?.tag === 'holder0');
console.log('  the members table holds the same tag in clear text: ' + (locked.inMembers.tag === 'holder0' && control.inMembers.tag === 'holder0' ? 'yes, with or without a revocation' : 'no'));
