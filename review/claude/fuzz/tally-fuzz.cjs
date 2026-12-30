// Differential test, generator side. Emits random public histories as JSON
// lines together with the outcome of reference/tally.cjs decision(). Pipe into
// tally_fuzz.py, which replays each line with audit/recount.py verify().
//
//   node review/claude/fuzz/tally-fuzz.cjs [seed] [count] | python3 -B review/claude/fuzz/tally_fuzz.py
//
// Synthetic aggregate rows only. Nothing here changes a rule or a reference file.
'use strict';
const {GENESIS, fingerprint, decision} = require('../../../reference/tally.cjs');

const seed = Number(process.argv[2] ?? 1), count = Number(process.argv[3] ?? 20000);
if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(count) || count < 1) {
  console.error('usage: tally-fuzz.cjs [seed] [count]');
  process.exit(2);
}

// mulberry32. Small, seeded and reproducible.
let state = seed >>> 0;
function rand() {
  state = (state + 0x6D2B79F5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1)); // inclusive
const chance = p => rand() < p;
const pick = list => list[int(0, list.length - 1)];
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const hex = () => Array.from({length:64}, () => '0123456789abcdef'[int(0, 15)]).join('');

const BIG = Math.floor(Number.MAX_SAFE_INTEGER / 100); // Largest pool both checkers accept.
const floorDiv = (a, b, c) => Number(BigInt(a) * BigInt(b) / BigInt(c));          // floor(a*b/c), exact
const ceilDiv = (a, b, c) => Number((BigInt(a) * BigInt(b) + BigInt(c) - 1n) / BigInt(c));

// One day's counts. `lean` biases toward a qualifying day so OFF results occur.
function counts(lean) {
  const shape = rand();
  const eligible = shape < 0.72 ? int(5, 200) : shape < 0.80 ? int(1, 4) :
    shape < 0.92 ? pick([5, 10, 20, 100, 200]) : BIG - int(0, 3);
  const floor15 = floorDiv(eligible, 15, 100); // cast must exceed this share
  const c = rand();
  let cast = lean ? clamp(floor15 + int(1, 3), 0, eligible) :
    c < 0.45 ? clamp(floor15 + pick([-1, 0, 1]), 0, eligible) :
    c < 0.90 ? int(0, Math.min(eligible, 1e9)) : c < 0.95 ? 0 : eligible;
  const need60 = ceilDiv(cast, 60, 100); // smallest off with at least 60%
  const o = rand();
  let off = lean ? clamp(need60 + int(0, 1), 0, cast) :
    o < 0.45 ? clamp(need60 + pick([-1, 0, 1]), 0, cast) :
    o < 0.90 ? int(0, Math.min(cast, 1e9)) : o < 0.95 ? 0 : cast;
  const fifth = Math.floor(eligible / 5); // largest issuer may hold at most this many
  const l = rand();
  let largest = (lean || l < 0.55) ? (fifth >= 1 ? int(1, Math.min(fifth, 1e9)) : 1) :
    l < 0.85 ? fifth + pick([-1, 0, 1]) : l < 0.90 ? 0 : l < 0.95 ? eligible + 1 : eligible;
  return {eligible, cast, off, largest: Math.max(0, largest)};
}

function link(rows, from = 0) {
  for (let i = from; i < rows.length; i++) {
    if (i > 0 && !rows[i].keep) rows[i].previous = rows[i - 1].tip;
    rows[i].tip = fingerprint(rows[i]);
  }
}

const defects = {
  'cast>eligible': (rows, k) => { rows[k].cast = rows[k].eligible + 1; link(rows, k); },
  'off>cast': (rows, k) => { rows[k].off = rows[k].cast + 1; link(rows, k); },
  'empty pool': (rows, k) => { Object.assign(rows[k], {eligible:0, cast:0, off:0, largest:0}); link(rows, k); },
  'pool above safe bound': (rows, k) => { rows[k].eligible = BIG + 1; link(rows, k); },
  'skipped day': (rows, k) => { for (let i = Math.max(1, k); i < rows.length; i++) rows[i].day++; link(rows, 1); },
  'repeated day': (rows, k) => { for (let i = Math.max(1, k); i < rows.length; i++) rows[i].day--; link(rows, 1); },
  'day 0': rows => { rows.forEach((r, i) => { r.day = i; }); link(rows); },
  'broken link': (rows, k) => { const i = Math.max(1, k); rows[i].previous = hex(); rows[i].keep = true; link(rows, i); },
  'first link not genesis': rows => { rows[0].previous = hex(); link(rows); },
  'wrong tip': (rows, k) => { rows[k].tip = hex(); },
  'fraction': (rows, k) => { rows[k][pick(['eligible','cast','off','largest','day'])] += 0.5; },
  'negative': (rows, k) => { rows[k][pick(['cast','off','largest'])] = -1; link(rows, k); },
  'number as text': (rows, k) => { const f = pick(['eligible','cast','off','largest','day']); rows[k][f] = String(rows[k][f]); },
  'extra field': (rows, k) => { rows[k].name = 'synthetic'; },
  'missing field': (rows, k) => { delete rows[k][pick(['eligible','cast','off','largest','previous','tip'])]; },
  'row is not an object': (rows, k) => { rows[k] = pick([null, [], 7, 'row']); },
  'single row': rows => { rows.length = 1; }
};
const names = Object.keys(defects);

for (let n = 0; n < count; n++) {
  const lean = chance(0.3);
  const start = chance(0.15) ? 1 : int(1, 30000);
  let rows = Array.from({length:int(2, 6)}, (_, i) => ({day:start + i, ...counts(lean && chance(0.8)), previous:GENESIS}));
  link(rows);
  const kind = [];
  if (chance(0.35)) {
    const name = pick(names);
    defects[name](rows, int(0, rows.length - 1));
    kind.push(name);
  }
  for (const row of rows) if (row && typeof row === 'object') delete row.keep;
  // Both sides pin the last record as the trusted checkpoint.
  const last = rows.at(-1);
  let day = last?.day, tip = last?.tip;
  if (chance(0.03)) { tip = hex(); kind.push('wrong checkpoint tip'); }
  else if (chance(0.03)) { day = Number(day) + 1; kind.push('wrong checkpoint day'); }
  // Evaluate exactly what the other side will parse.
  const sent = JSON.parse(JSON.stringify({rows, day, tip}));
  let js;
  try { js = decision(sent.rows, {day:sent.day, tip:sent.tip}, sent.day).signal; }
  catch (error) {
    // Only a deliberate check counts as a rejection. Anything else is a crash.
    js = error.code === 'ERR_ASSERTION' ? 'REJECT' : 'CRASH ' + error.name + ': ' + error.message;
  }
  process.stdout.write(JSON.stringify({...sent, js, kind:kind.length ? kind : ['well formed']}) + '\n');
}
