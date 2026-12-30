// ARCHITECTURE_SPEC.md:165 says totals are published without exposing individual choices.
'use strict';
const {fixture, START} = require('../../../tests/support/fixtures.cjs');
const {DAY} = require('../../../reference/proofs.cjs');
const f = fixture();
try {
  f.records.enroll(...f.credential(0));
  f.records.edit(...f.edit(0, 0, 'OFF'));
  const a = f.records.closeDay(START + DAY);
  for (let i = 1; i < 6; i++) f.records.enroll(...f.credential(i, undefined, 1, START + DAY));
  f.records.edit(...f.edit(0, 1, 'WITHDRAW', START + DAY));
  const b = f.records.closeDay(START + 2 * DAY);
  const show = r => `${r.off} OFF of ${r.cast} choices, ${r.eligible} eligible`;
  console.log('  Day 1 public row: ' + show(a) + ' (one member, choice OFF)');
  console.log('  Day 2 public row: ' + show(b) + ' (the same member withdrew)');
  const exposed = a.eligible === 1 && a.off === 1 && b.cast === 0;
  console.log((exposed ? 'DIFFERS' : 'AGREES') + '   the public rows ' +
    (exposed ? 'reveal' : 'do not reveal') + ' this member\'s choice and withdrawal. No minimum group size applies');
} finally { f.cleanup(); }
