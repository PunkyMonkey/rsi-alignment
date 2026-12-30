// Two issuer revocations while requests to advance the witness are lost,
// then an unrelated write, then the cutoff. Works on main and on pull request 5.
// On main everything after the first revocation is refused. On pull request 5
// the second revocation leaves no trace and its member is counted.
//   node review/claude/pr5/06d-two-revocations.cjs /absolute/path/to/checkout
'use strict';
const root = process.argv[2] ?? process.env.RSI_TREE ?? require('node:path').join(__dirname, '../../..');
const {fixture, START} = require(root + '/tests/support/fixtures.cjs');
const {registry} = require(root + '/reference/registry.cjs');
const {DAY, signAs} = require(root + '/reference/proofs.cjs');
const attempt = fn => { try { return 'accepted ' + JSON.stringify(fn() ?? null).slice(0, 80); } catch (e) { return 'refused: ' + String(e.message).split('\n')[0]; } };
const f = fixture();
try {
  for (let i = 0; i < 6; i++) f.records.enroll(...f.credential(i));
  ['OFF', 'OFF', 'OFF'].forEach((c, i) => f.records.edit(...f.edit(i, 0, c)));
  const t = START + DAY - 5000;
  const lost = (i, now) => {
    const cfg = f.witness(f.file);
    const client = registry(f.file, f.authority, f.secret, undefined, {...cfg, exchange: q => { if (q.next !== null) throw new Error('request lost'); return cfg.exchange(q); }});
    const fields = [f.holders[i].id, 1];
    try { return attempt(() => client.revoke(fields, signAs(f.issuers[i], 'revoke', fields), now)); } finally { client.close(); }
  };
  console.log('issuer0 revokes holder0, request lost :', lost(0, t));
  console.log('issuer1 revokes holder1, request lost :', lost(1, t + 1000));
  console.log('holder2 withdraws                     :', attempt(() => f.records.edit(...f.edit(2, 1, 'WITHDRAW', t + 3000))));
  console.log('cutoff                                :', attempt(() => f.records.closeDay(START + DAY)));
} finally { f.cleanup(); }
