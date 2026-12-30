// ARCHITECTURE_SPEC.md:108 says a person can withdraw at any time.
'use strict';
const {fixture, START} = require('../../../tests/support/fixtures.cjs');
const {DAY} = require('../../../reference/proofs.cjs');
const attempt = f => { try { return 'accepted, revision ' + f(); } catch (e) { return 'refused: ' + e.message; } };
const seen = [];
function trial(label, prepare, at) {
  const f = fixture();
  try {
    f.records.enroll(...f.credential(0, undefined, 1, START, START + (label === 'lapsed' ? DAY / 2 : 90 * DAY)));
    f.records.edit(...f.edit(0, 0, 'OFF'));
    prepare(f);
    const result = attempt(() => f.records.edit(...f.edit(0, 1, 'WITHDRAW', at)));
    seen.push(result);
    console.log('  ' + label.padEnd(16) + result);
  } finally { f.cleanup(); }
}
trial('control', () => {}, START + 1000);
trial('issuer removed', f => f.authority.revoke('issuer0'), START + 1000);
trial('lapsed', () => {}, START + DAY / 2);
trial('day not closed', () => {}, START + DAY);
console.log((seen.every(s => s.startsWith('accepted')) ? 'AGREES' : 'DIFFERS') +
  '   ' + seen.filter(s => s.startsWith('refused')).length + ' of 4 withdrawals refused');
