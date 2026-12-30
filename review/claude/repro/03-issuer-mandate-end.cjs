// An issuer whose mandate ends while its credentials are still valid halts the
// registry. The cutoff refuses to count that issuer's members, and the issuer,
// the only party able to revoke them, can no longer sign.
// Two schedules: the mandate ends exactly at a cutoff, and at midday.
// Synthetic data, disposable files. Calls the reference code, changes no rule.
'use strict';
const {join} = require('node:path');
const {fixture, START, DAY, HOUR, signAs, attempt, show, finish} = require('../lib.cjs');
const {trust} = require('../../../reference/proofs.cjs');
const {registry} = require('../../../reference/registry.cjs');
const refused = (result, reason) => !result.ok && reason.test(result.error);
const MANDATE = /inactive mandate/, ORDER = /close the previous day first/, CUTOFF = /cutoff/;

const f = fixture();
const opened = [];
// A separate registry whose roster ends issuer0's mandate at `until`. 24 members,
// four per issuer, 90-day credentials. holder0 belongs to issuer0, holder1 to issuer1.
function open(name, until) {
  const authority = trust(f.roster.map(e => e.id === 'issuer0' ? {...e, until} : e));
  const path = join(f.dir, name);
  const r = registry(path, authority, f.secret, START, f.witness(path));
  opened.push(r);
  for (let i = 0; i < 24; i++) r.enroll(...f.credential(i));
  for (const [i, action] of [[0,'OFF'],[1,'OFF'],[2,'ON']]) r.edit(...f.edit(i, 0, action));
  const first = r.closeDay(START + DAY);
  return {r, first};
}
const revocation = i => {
  const fields = ['holder' + i, 1];
  return [fields, signAs(f.issuers[0], 'revoke', fields)];
};

try {
  const cutoff = START + 2 * DAY;

  // Schedule A. The mandate ends at the day-2 cutoff.
  const a = open('ends-at-cutoff.sqlite', cutoff);
  const close = attempt(() => a.r.closeDay(cutoff));
  const revoke = attempt(() => a.r.revoke(...revocation(0), cutoff));
  const own = attempt(() => a.r.edit(...f.edit(0, 1, 'WITHDRAW', cutoff)));
  const other = attempt(() => a.r.edit(...f.edit(1, 1, 'WITHDRAW', cutoff)));
  const nextDay = attempt(() => a.r.closeDay(cutoff + DAY));
  const again = attempt(() => a.r.closeDay(cutoff));
  const published = a.r.history().length;
  // The registry takes the time from its caller. One millisecond earlier the mandate still holds.
  const earlier = [0, 6, 12, 18].map(i => attempt(() => a.r.revoke(...revocation(i), cutoff - 1)));
  const reopened = attempt(() => a.r.closeDay(cutoff));

  // Schedule B. The mandate ends at midday on day 1. One hour later:
  const b = open('ends-at-midday.sqlite', START + DAY + 12 * HOUR);
  const hourLater = START + DAY + 13 * HOUR;
  const revokeB = attempt(() => b.r.revoke(...revocation(0), hourLater));
  const ownB = attempt(() => b.r.edit(...f.edit(0, 1, 'WITHDRAW', hourLater)));
  const otherB = attempt(() => b.r.edit(...f.edit(1, 1, 'WITHDRAW', hourLater)));
  const closeB = attempt(() => b.r.closeDay(cutoff));
  const nextB = attempt(() => b.r.closeDay(cutoff + DAY));
  const publishedB = b.r.history().length;

  finish('03', 'An issuer whose mandate ends with valid credentials outstanding halts the registry', [
    ['Before the mandate ends (both schedules)',
      'Day 1 closes with all six issuers active.',
      [a, b].map(x => 'WORKS: ' + x.first.eligible + ' eligible, largest issuer ' + x.first.largest).join(' | '),
      [a, b].every(x => x.first.eligible === 24 && x.first.largest === 4)],
    ['A. Mandate ends at the cutoff: closing that day',
      'Issuer0\'s members stop counting or are marked uncertain. Everyone else is counted.',
      show(close), refused(close, MANDATE)],
    ['A. Same moment: issuer0 revokes its member, that member withdraws, another issuer\'s member withdraws',
      'At least the member of the other issuer is served.',
      'revocation ' + show(revoke) + ' | own member ' + show(own) + ' | other member ' + show(other),
      [revoke, own, other].every(result => refused(result, ORDER))],
    ['A. One day later',
      'Counting resumes without issuer0.',
      'closing at the actual time ' + show(nextDay) + ' | closing the missed cutoff ' + show(again) +
        ' | public history still has ' + published + ' record',
      refused(nextDay, CUTOFF) && refused(again, MANDATE) && published === 1],
    ['A. The only way forward found: a clock one millisecond before the mandate ended',
      'An ended mandate cannot sign, whatever time the operator supplies.',
      'issuer0 revokes its four members: ' + earlier.map(show).join(', ') + ' | then the cutoff ' +
        (reopened.ok ? 'closes with ' + reopened.value.eligible + ' eligible' : show(reopened)),
      earlier.every(result => result.ok) && reopened.ok && reopened.value.eligible === 20],
    ['B. Mandate ends at midday: an hour later issuer0 revokes its own member',
      'Some party can remove the affected credentials.',
      show(revokeB), refused(revokeB, MANDATE)],
    ['B. That member withdraws',
      'A person can withdraw at any time.',
      show(ownB), refused(ownB, MANDATE)],
    ['B. A member of another issuer withdraws in the same hour',
      'Accepted.',
      otherB.ok ? 'WORKS: accepted, revision ' + otherB.value : show(otherB), otherB.ok && otherB.value === 2],
    ['B. The next cutoff, and the day after',
      'The other 20 members are counted, including the withdrawal just accepted.',
      'cutoff ' + show(closeB) + ' | a day later ' + show(nextB) + ' | public history still has ' + publishedB + ' record',
      refused(closeB, MANDATE) && refused(nextB, CUTOFF) && publishedB === 1]
  ]);
} finally {
  try { for (const r of opened) r.close(); } finally { f.cleanup(); }
}
