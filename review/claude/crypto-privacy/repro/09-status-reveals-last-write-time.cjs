// Claim (a). A holder who may choose "now" bisects for the registry's last write.
'use strict';
const {reproduce, attempt} = require('./run.cjs');
const {START} = require('../../../../tests/support/fixtures.cjs');
const {DAY} = require('../../../../reference/proofs.cjs');
reproduce('status finds another member\'s write time, and a lapsed holder cannot ask', f => {
  f.populate(11);
  const secretTime = START + 45_296_789;
  f.records.edit(...f.edit(7, 1, 'WITHDRAW', secretTime)); // another member
  let low = START, high = START + DAY - 1, calls = 0;
  while (low < high) {
    const mid = Math.floor((low + high) / 2); calls++;
    const answer = attempt(() => f.records.withdrawalStatus(...f.status(0, 1, mid)));
    if (answer.startsWith('ok')) high = mid; else low = mid + 1;
  }
  console.log('actual last write', secretTime - START, 'ms | found', low - START, 'ms after', calls, 'status calls');
  const g = require('../../../../tests/support/fixtures.cjs').fixture();
  try {
    g.records.enroll(...g.credential(0, g.issuers[0], 1, START, START + 5000));
    g.records.edit(...g.edit(0, 0, 'OFF'));
    g.records.edit(...g.edit(0, 1, 'WITHDRAW'));
    const before = attempt(() => g.records.withdrawalStatus(...g.status(0, 1, START + 4999)));
    const after = attempt(() => g.records.withdrawalStatus(...g.status(0, 1, START + 5000)));
    g.records.enroll(...g.credential(0, g.issuers[0], 2, START + 5000));
    const renewed = attempt(() => g.records.withdrawalStatus(...g.status(0, 1, START + 5000)));
    console.log('before lapse:', before, '| after lapse:', after, '| after renewal:', renewed);
    return low === secretTime && before === 'ok "accepted"' && /inactive credential/.test(after) && renewed === 'ok "unknown"';
  } finally { g.cleanup(); }
});
