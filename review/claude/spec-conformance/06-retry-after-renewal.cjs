// VERIFICATION.md:14 says a retry of the last accepted edit within its window returns the same revision.
'use strict';
const {fixture, START} = require('../../../tests/support/fixtures.cjs');
const f = fixture();
try {
  f.records.enroll(...f.credential(0));
  f.records.edit(...f.edit(0, 0, 'OFF'));
  const withdrawal = f.edit(0, 1, 'WITHDRAW', START);
  console.log('  withdrawal accepted, revision ' + f.records.edit(...withdrawal));
  console.log('  retry before renewal, revision ' + f.records.edit(...withdrawal));
  console.log('  early verification renewal, revision ' + f.records.enroll(...f.credential(0, undefined, 2, START + 1)));
  let retry;
  try { retry = 'revision ' + f.records.edit(withdrawal[0], withdrawal[1], START + 2); }
  catch (e) { retry = 'refused: ' + e.message; }
  const status = f.records.withdrawalStatus(...f.status(0, 1, START + 2));
  console.log('  same retry 2 ms after signing: ' + retry + '; withdrawal status: ' + status);
  console.log((retry === 'revision 2' ? 'AGREES' : 'DIFFERS') + '   renewal erases the retry record. The withdrawal itself stays in force');
} finally { f.cleanup(); }
