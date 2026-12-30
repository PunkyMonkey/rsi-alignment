// One issuer above 20% of the pool for a single day stops every lease, and
// returning to balanced shares does not restore them. Each decision rechecks
// the cap on every earlier day, so the one bad record stays in force.
// Synthetic data, disposable files. Calls the reference code, changes no rule.
'use strict';
const {join} = require('node:path');
const {fixture, START, checkpoint, DAY, HOUR, signAs, extraHolder, credentialFor,
  attempt, show, finish} = require('../lib.cjs');
const {decision} = require('../../../reference/tally.cjs');
const {provider} = require('../../../reference/provider.cjs');
const {issuerAllowed} = require('../../../core/policy.cjs');
const blocked = result => !result.ok && /issuer concentration or empty pool/.test(result.error);
const lease = result => result.event + ', ' + (result.allowed ? 'covered task allowed' : 'covered task stopped') +
  ', state ' + result.state;

const f = fixture();
let gate;
try {
  const r = f.records;
  const [day2, day3, day4, day5] = [2, 3, 4, 5].map(n => START + n * DAY);
  f.populate(11); // 100 members. Issuer shares 17, 17, 17, 17, 16, 16. 11 of 20 choices are OFF.
  const first = r.closeDay(START + DAY);
  r.closeDay(day2);
  const decide = today => attempt(() => decision(r.history(), checkpoint(first), today / DAY).signal);
  const before = decide(day2);

  // One provider with a lease issued and renewed under the two balanced days.
  const path = join(f.dir, 'lease.sqlite');
  gate = provider(path, f.scope(), f.authority, checkpoint(first), f.witness(path));
  const issued = gate.check(day2, f.packet(0, day2));

  // Issuer0 signs five more credentials during day 2. Its signature is all the registry asks for.
  const extras = Array.from({length:5}, (_, i) => extraHolder('extra' + i));
  for (const holder of extras) r.enroll(...credentialFor(holder, f.issuers[0], day2 + 1000));
  const renewed = gate.check(day2 + 18 * HOUR, f.packet(0, day2 + 18 * HOUR));
  const deadline = renewed.expires;

  const third = r.closeDay(day3);
  const onDay3 = decide(day3);
  const packet3 = attempt(() => f.packet(0, day3 + 6 * HOUR));
  const morning = gate.check(day3 + 6 * HOUR, packet3.ok ? packet3.value : undefined);

  // Issuer0 revokes the five again. Days 4 and 5 are back to 17 of 100.
  for (const holder of extras) {
    const fields = [holder.id, 1];
    r.revoke(fields, signAs(f.issuers[0], 'revoke', fields), day3 + 1000);
  }
  const evening = gate.check(deadline);
  const fourth = r.closeDay(day4);
  const onDay4 = decide(day4);
  const fifth = r.closeDay(day5);
  const onDay5 = decide(day5);
  const packet5 = attempt(() => f.packet(0, day5 + 6 * HOUR));
  const later = gate.check(day5 + 6 * HOUR, packet5.ok ? packet5.value : undefined);
  const share = row => row.largest + ' of ' + row.eligible + ' (' + (100 * row.largest / row.eligible).toFixed(2) + '%)';

  finish('02', 'One issuer over the cap for one day stops every lease for good', [
    ['Day 2, shares balanced',
      'Collective result ON at 11 of 20 OFF. The provider holds a renewed lease.',
      'result ' + (before.ok ? before.value : show(before)) + '; lease ' + lease(renewed) + ', deadline day 3 18:00',
      before.ok && before.value === 'ON' && issued.allowed && renewed.event === 'renewed' && deadline === day3 + 18 * HOUR],
    ['Issuer0 signs five more credentials on day 2, and day 3 closes',
      'An issuer-level review (specification 2.1). The count of choices is unchanged and stays usable.',
      'largest issuer ' + share(third) + ', ' + third.off + ' of ' + third.cast + ' OFF; decision ' + show(onDay3) +
        '; renewal packet ' + show(packet3),
      third.eligible === 105 && third.largest === 22 && third.cast === 20 && third.off === 11 &&
        blocked(onDay3) && blocked(packet3)],
    ['The provider on day 3',
      'Renewal every six hours while the result is ON.',
      '06:00 ' + lease(morning) + ', deadline unchanged; 18:00 ' + lease(evening),
      morning.event === 'withheld' && morning.allowed && morning.expires === deadline &&
        evening.state === 'expired' && !evening.allowed && evening.expires === deadline],
    ['Issuer0 revokes the five. Days 4 and 5 close with balanced shares',
      'Decisions resume once the pool is back under the cap.',
      'day 4 largest issuer ' + share(fourth) + ', decision ' + show(onDay4) + '; day 5 largest issuer ' + share(fifth) +
        ', decision ' + show(onDay5),
      [fourth, fifth].every(row => row.eligible === 100 && row.largest === 17 && issuerAllowed(row.eligible, row.largest)) &&
        blocked(onDay4) && blocked(onDay5)],
    ['The provider on day 5',
      'Some way back to a valid lease.',
      'renewal packet ' + show(packet5) + '; check ' + lease(later),
      blocked(packet5) && later.state === 'expired' && !later.allowed]
  ]);
} finally {
  try { gate?.close(); } finally { f.cleanup(); }
}
