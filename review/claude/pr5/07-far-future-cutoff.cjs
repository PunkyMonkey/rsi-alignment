// A cutoff called with a day far in the future.
// On main it is refused and nothing changes. On pull request 5 at 7dbe787 it is
// recorded as a missed range, the private clock moves 400 days ahead, and an
// edit at the actual time is then refused as a clock rollback.
//
//   node review/claude/pr5/07-far-future-cutoff.cjs /absolute/path/to/checkout
//   node review/claude/pr5/07-far-future-cutoff.cjs --contract /absolute/path/to/checkout
//
// The contract, for a fix: after a cutoff 400 days ahead, a member can still
// withdraw at the actual time, and the cutoff for the actual next day still works.
// How the far cutoff itself is answered is left open.
// Synthetic data only. No rule or reference code changes.
'use strict';
const args = process.argv.slice(2);
const contract = args.includes('--contract');
const root = args.find(a => a !== '--contract') ?? process.env.RSI_TREE ?? require('node:path').join(__dirname, '../../..');
const {fixture, START} = require(root + '/tests/support/fixtures.cjs');
const {DAY} = require(root + '/reference/proofs.cjs');
const attempt = fn => {
  try { return {ok:true, text:'accepted ' + JSON.stringify(fn() ?? null).slice(0, 70)}; }
  catch (e) { return {ok:false, text:'refused: ' + (e.code ? e.code + ' ' : '') + String(e.message).split('\n')[0].slice(0, 90)}; }
};
const f = fixture();
try {
  for (let i = 0; i < 6; i++) f.records.enroll(...f.credential(i));
  ['OFF', 'ON', 'OFF'].forEach((c, i) => f.records.edit(...f.edit(i, 0, c)));
  const far = attempt(() => f.records.closeDay(START + 400 * DAY));
  const edit = attempt(() => f.records.edit(...f.edit(0, 1, 'WITHDRAW', START + 60000)));
  const next = attempt(() => f.records.closeDay(START + DAY));
  console.log('cutoff 400 days ahead              :', far.text);
  console.log('holder0 withdraws at the actual time:', edit.text);
  console.log('cutoff for the actual next day      :', next.text);
  const met = edit.ok && next.ok;
  if (contract) {
    console.log(met ? 'CONTRACT MET' : 'CONTRACT NOT MET');
    process.exitCode = met ? 0 : 1;
  } else {
    console.log(met ? 'NOT REPRODUCED: work continues at the actual time' : 'REPRODUCED: one wrong clock value is final');
    process.exitCode = 0;
  }
} finally { f.cleanup(); }
