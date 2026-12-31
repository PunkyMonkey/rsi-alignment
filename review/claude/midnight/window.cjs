// Measurements for the question "one or five minutes to verify the midnight
// count?" (issue 14). Nothing here changes a rule. Synthetic data only.
//
//   node review/claude/midnight/window.cjs [tree]
//
// 1. How long does the registry need to settle an interrupted withdrawal once
//    the witness answers again? Measured in real milliseconds on this machine.
// 2. A witness that cannot be reached from five seconds before midnight for
//    10 s, 45 s, 2 min, 4 min and 10 min: when is the count published today,
//    how long is every member locked out, and does the count equal the control?
'use strict';
const path = require('node:path');
const tree = path.resolve(process.argv[2] ?? path.join(__dirname, '../../..'));
const from = name => require(path.join(tree, name));
const {fixture, START} = from('tests/support/fixtures.cjs');
const {registry} = from('reference/registry.cjs');
const {DAY, trust} = from('reference/proofs.cjs');
const M = START + 2 * DAY; // the midnight under test

function world() {
  const f = fixture();
  f.populate(11);                    // 20 choices, 11 OFF
  f.records.closeDay(START + DAY);   // one ordinary day first
  return f;
}
// A registry client whose requests to the witness can be lost.
function client(f, fate) {
  const cfg = f.witness(f.file);
  return registry(f.file, trust(f.roster, f.witnessConfig(f.file)), f.secret, undefined, {...cfg, exchange(request) {
    const how = fate(request);
    if (how === 'offline') throw new Error('witness offline');
    if (how === 'request' && request.next) throw new Error('request lost');
    const reply = cfg.exchange(request);
    if (how === 'reply' && request.next) throw new Error('reply lost');
    return reply;
  }});
}
const ms = fn => { const t = process.hrtime.bigint(); fn(); return Number(process.hrtime.bigint() - t) / 1e6; };
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

// ---- 1. Time to settle one interrupted withdrawal -------------------------
const settle = {plain: [], reply: [], request: []};
for (let run = 0; run < 15; run++) {
  for (const kind of ['plain', 'reply', 'request']) {
    const f = world();
    try {
      if (kind !== 'plain') {
        const lossy = client(f, () => kind);
        try { lossy.edit(...f.edit(3, 1, 'WITHDRAW', M - 2000)); } catch { /* interrupted on purpose */ } finally { lossy.close(); }
      }
      // The first thing the registry does afterwards: one member asks for a status.
      settle[kind].push(ms(() => f.records.withdrawalStatus(...f.status(3, 1, M - 1000))));
    } finally { f.cleanup(); }
  }
}
console.log('1. First operation after an interrupted withdrawal, median of 15 runs, real time');
console.log('   nothing interrupted                         ' + median(settle.plain).toFixed(1) + ' ms');
console.log('   reply lost (the witness had accepted it)    ' + median(settle.reply).toFixed(1) + ' ms');
console.log('   request lost (the witness never saw it)     ' + median(settle.request).toFixed(1) + ' ms');

// ---- 2. Witness unreachable across midnight -------------------------------
console.log('\n2. Witness unreachable from 5 s before midnight. Member 3 withdrew 6 s before midnight. The witness accepted it and the reply was lost.');
console.log('   Today the cutoff is tried at midnight and every 5 s until it works.');
console.log('   | Outage after midnight | Count published | Others locked out | Count equals control |');
console.log('   |---|---|---|---|');
function control() {
  const f = world();
  try {
    f.records.edit(...f.edit(3, 1, 'WITHDRAW', M - 6000));
    return JSON.stringify(f.records.closeDay(M));
  } finally { f.cleanup(); }
}
const expected = control();
for (const outage of [10, 45, 120, 240, 600]) {
  const f = world();
  try {
    let clock = M - 5000;
    const r = client(f, request => clock < M + outage * 1000 ? 'offline' : 'pass');
    try {
      // The withdrawal reached the witness just before the outage; its reply was lost.
      const early = client(f, () => 'reply');
      try { early.edit(...f.edit(3, 1, 'WITHDRAW', M - 6000)); } catch {} finally { early.close(); }
      let published = null, firstFree = null, row = null;
      for (clock = M; clock <= M + 700000; clock += 5000) {
        // Another member tries to withdraw one second after each cutoff attempt.
        if (published === null) { try { row = r.closeDay(clock); published = clock; } catch {} }
        if (firstFree === null) {
          try { r.edit(...f.edit(7, 1, 'WITHDRAW', clock + 1000)); firstFree = clock + 1000; } catch {}
        }
        if (published !== null && firstFree !== null) break;
      }
      const s = t => t === null ? 'never in 700 s' : (t - M) / 1000 + ' s after midnight';
      console.log('   | ' + outage + ' s | ' + s(published) + ' | until ' + s(firstFree) + ' | ' +
        (row ? (JSON.stringify(row) === expected ? 'yes' : 'NO') : 'no count') + ' |');
    } finally { r.close(); }
  } finally { f.cleanup(); }
}
console.log('\n   Under a fixed window, the count would be taken at the end of the window if it can be verified by then,');
console.log('   and withheld otherwise. With the outages above: one minute verifies 10 s and 45 s. Five minutes also');
console.log('   verifies 2 min and 4 min. Ten minutes is withheld under both, and published late today.');
