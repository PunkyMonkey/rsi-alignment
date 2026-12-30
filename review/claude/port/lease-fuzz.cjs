// Differential test, generator side. Emits inputs as JSON lines together with
// what core/policy.cjs returned for them. Pipe into lease_fuzz.py, which
// replays every line through the Python port in trial_v1.py.
//
//   node review/claude/port/lease-fuzz.cjs [seed] [count] [kind] | python3 -B review/claude/port/lease_fuzz.py
//
// kind   lease     random lease traces from a fresh state, plus malformed stored states (default)
//        grid      every combination of a small set of stored states, times and signals
//        reach     which stored states the function can produce, and which it accepts
//        signal    trialSignal, qualifies and issuerAllowed
//        coverage  coverageFloor
//        ramp      assessRamp
//
// grid and reach enumerate a fixed set, so seed and count change nothing there.
//
// Synthetic numbers only. Nothing here changes a rule or touches a reference file.
'use strict';
const {writeSync} = require('node:fs');
const {createHash} = require('node:crypto');
const policy = require('../../../core/policy.cjs');
const {HOUR, DAY, STEP} = policy;
const MAX = Number.MAX_SAFE_INTEGER;
const KINDS = ['lease', 'grid', 'reach', 'signal', 'coverage', 'ramp'];

const words = process.argv.slice(2);
const kind = words.find(word => KINDS.includes(word)) ?? 'lease';
const [seed = 1, count = kind === 'ramp' ? 2000 : 20000] = words.filter(word => !KINDS.includes(word)).map(Number);
if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(count) || count < 1) {
  console.error('usage: lease-fuzz.cjs [seed] [count] [' + KINDS.join('|') + ']');
  process.exit(2);
}

// mulberry32. Small, seeded and reproducible.
let cursor = seed >>> 0;
function rand() {
  cursor = (cursor + 0x6D2B79F5) >>> 0;
  let t = cursor;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));        // inclusive, spans below 2^32
const wide = (lo, hi) => lo + (Math.floor(rand() * 2 ** 21) * 2 ** 32 + Math.floor(rand() * 2 ** 32)) % (hi - lo + 1);
const chance = p => rand() < p;
const pick = list => list[int(0, list.length - 1)];

// JSON cannot carry undefined, NaN or the infinities. Both sides use these tags.
const enc = v => v === undefined ? {$:'undefined'} :
  typeof v === 'number' && !Number.isFinite(v) ? {$:String(v)} :
  Array.isArray(v) ? v.map(enc) :
  v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v;
const TAGS = {undefined:undefined, NaN:NaN, Infinity:Infinity, '-Infinity':-Infinity};
const dec = v => Array.isArray(v) ? v.map(dec) :
  v && typeof v === 'object' ? ('$' in v ? TAGS[v.$] : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)]))) : v;
// JavaScript evaluates exactly what the line carries, so both sides see the same data.
const wire = v => dec(JSON.parse(JSON.stringify(enc(v))));
// Output is written synchronously and completely, so nothing is pending when the
// process ends. The last line says how many lines came before it. The replay side
// refuses a stream without that line, because a generator that stopped half way
// must not pass as a clean run.
let held = '', written = 0;
function flush() {
  for (let bytes = Buffer.from(held), at = 0; at < bytes.length;) {
    try { at += writeSync(1, bytes, at); } catch (error) { if (error.code !== 'EAGAIN') throw error; }
  }
  held = '';
}
function put(text) {
  held += text + '\n';
  written++;
  if (held.length > 65536) flush();
}
const emit = line => put(JSON.stringify(line));
const isObject = v => v !== null && typeof v === 'object';
// A refusal is 'T' when it is the intended one. Anything else is reported with its text.
const refusal = error => error instanceof TypeError && error.message === 'Invalid trial lease input' ? 'T' :
  ['X', (error?.constructor?.name ?? typeof error) + ': ' + (error?.message ?? error)];
const guarded = fn => { try { return fn(); } catch (error) { return ['X', (error?.constructor?.name ?? typeof error) + ': ' + (error?.message ?? error)]; } };

emit({t:'constants', js:{HOUR, DAY, STEP, SUNSET:policy.SUNSET, REVIEW:policy.REVIEW, SEATS:policy.SEATS, QUORUM:policy.QUORUM}, seed, count, kind});

// ---------------------------------------------------------------- lease traces

const FRESH = {state:'new', seen:0, expires:0, lastSlot:-1};
const TOP = Math.floor((MAX - DAY) / STEP) * STEP;      // last slot whose lease still fits
const NEAR_MAX = [MAX - DAY, MAX - DAY + 1, MAX - DAY - 1, MAX, MAX - 1, TOP, TOP - 1, TOP + 1, TOP + STEP, TOP - STEP, 2 ** 53];
const BAD_TIMES = [-1, -STEP, 0.5, 1e21, NaN, Infinity, -Infinity, '0', '21600000', null, undefined, true, false, {}, [], [0]];
const BAD_SIGNALS = ['PENDING', 'review', 'LOCKED', 'on', 'off', 'ON ', '', true, false, 0, 1, {}, [], ['ON'], undefined, NaN];
const PROFILES = [
  [['ON', 0.78], [null, 0.14], ['OFF', 0.03]],
  [['ON', 0.40], [null, 0.30], ['OFF', 0.22]],
  [['ON', 0.15], [null, 0.70], ['OFF', 0.10]]
];
const START = Date.UTC(2027, 0, 1);
const FIRST = [() => 0, () => int(0, 2 * DAY), () => START + int(0, 3 * DAY), () => wide(0, 2 ** 52),
  () => MAX - DAY - int(0, 400) * DAY - int(0, DAY)];

function signalFor(profile) {
  let r = rand();
  for (const [signal, share] of profile) if ((r -= share) < 0) return signal;
  return pick(BAD_SIGNALS);
}

function timeFor(prior, first) {
  const {seen, expires, lastSlot} = prior;
  const edge = (Math.floor(seen / STEP) + 1) * STEP;     // the next slot boundary
  const r = rand();
  if (first && r < 0.5) return pick(FIRST)();
  if (r < 0.26) return seen + int(0, 30 * HOUR);
  if (r < 0.38) return edge + pick([-1, 0, 1]);
  if (r < 0.52) return expires > 0 ? expires + pick([-1, 0, 1]) : seen + int(0, STEP);
  if (r < 0.58) return seen;
  if (r < 0.65) return seen - (chance(0.5) ? 1 : int(1, DAY));
  if (r < 0.70) return seen + int(1, 400) * DAY + int(0, STEP);
  if (r < 0.76) return seen + int(0, STEP - 1);
  if (r < 0.81) return pick(NEAR_MAX);
  if (r < 0.86) return pick(BAD_TIMES);
  if (r < 0.93) return lastSlot >= 0 ? lastSlot + pick([0, STEP, STEP - 1, DAY - 1, DAY, DAY + 1, 2 * DAY]) : int(0, DAY);
  return seen + int(0, 3) * STEP + pick([0, 1, STEP - 1]);
}

function step(prior, now, signal) {
  const [n, s] = [wire(now), wire(signal)];
  let out;
  try {
    const r = policy.advanceLease(prior, n, s);
    out = [r.state, r.seen, r.lastSlot, r.expires, r.event, r.allowed];
    return {line:[enc(now), enc(signal), out], next:r};
  } catch (error) {
    return {line:[enc(now), enc(signal), refusal(error)], next:null};
  }
}

function trace() {
  let prior = FRESH;
  const profile = pick(PROFILES), steps = [];
  for (let i = 0, n = int(1, 12); i < n; i++) {
    const {line, next} = step(prior, timeFor(prior, i === 0), signalFor(profile));
    steps.push(line);
    // As in tests/core.test.cjs, the returned object is the next stored state.
    if (next) prior = next;
  }
  emit({t:'lease', s:steps});
}

// Stored states the function can produce, for mutation.
function producible() {
  const k = pick([0, 1, int(0, 2000), Math.floor(START / STEP) + int(0, 8), wide(0, Math.floor((MAX - 2 * DAY) / STEP))]);
  const L = k * STEP, E = L + DAY;
  const within = () => L + int(0, DAY - 1), late = () => E + pick([0, 1, int(0, 3 * DAY)]);
  const any = () => pick([0, 1, int(0, 5 * DAY), L, E]);
  return pick([
    () => ({state:'new', seen:any(), expires:0, lastSlot:-1}),
    () => ({state:'issued', seen:within(), expires:E, lastSlot:L}),
    () => ({state:'off', seen:within(), expires:E, lastSlot:L}),
    () => ({state:'off', seen:any(), expires:0, lastSlot:-1}),
    () => ({state:'expired', seen:late(), expires:E, lastSlot:L}),
    () => ({state:'expired', seen:any(), expires:0, lastSlot:-1}),
    () => ({state:'fault', seen:pick([within, late])(), expires:E, lastSlot:L}),
    () => ({state:'fault', seen:any(), expires:0, lastSlot:-1})
  ])();
}

function malformed() {
  if (chance(0.04)) return pick([null, undefined, 0, 'new', true, [], ['new', 0, -1, 0]]);
  const prior = producible();
  const {seen, expires, lastSlot} = prior;
  const changes = [
    () => { prior.state = pick(['NEW', 'paused', 'renewed', '', null, undefined, 0, true, ['new']]); },
    () => { delete prior[pick(['state', 'seen', 'expires', 'lastSlot'])]; },
    () => { prior.state = pick(['new', 'issued', 'off', 'fault', 'expired']); },
    () => { prior.seen = pick([-1, 0.5, '0', null, NaN, 2 ** 53, MAX, MAX - DAY + 1, lastSlot - 1, lastSlot, expires - 1, expires, expires + 1, 0]); },
    () => { prior.lastSlot = pick([-1, -2, 0, 1, STEP - 1, STEP, STEP + 1, lastSlot + STEP, lastSlot - STEP, lastSlot + 1, seen,
      seen + STEP - seen % STEP, '0', null, 0.5, true]); },
    () => { prior.expires = pick([0, 1, DAY, lastSlot + DAY, lastSlot + DAY - 1, lastSlot + DAY + 1, lastSlot + STEP, seen, seen + 1,
      seen - 1, '0', null, MAX, 2 ** 53]); },
    () => { Object.assign(prior, {lastSlot:-1, expires:0}); },
    () => { const L = int(0, 50) * STEP; Object.assign(prior, {lastSlot:L, expires:L + DAY, seen:L + pick([-1, 0, DAY - 1, DAY, DAY + 1])}); },
    () => {}                                             // unchanged: a producible state
  ];
  for (let i = int(1, 2); i > 0; i--) pick(changes)();
  return prior;
}

function single() {
  const prior = malformed(), stored = wire(prior);
  const num = v => Number.isSafeInteger(v) ? v : 0;
  const seen = num(stored?.seen), expires = num(stored?.expires);
  const now = chance(0.06) ? pick(BAD_TIMES) : pick([seen, seen + 1, seen - 1, expires, expires - 1, expires + 1,
    seen + STEP, seen + DAY, (Math.floor(seen / STEP) + 1) * STEP, seen + int(0, 2 * DAY)]);
  const signal = chance(0.06) ? pick(BAD_SIGNALS) : pick([null, 'ON', 'OFF']);
  emit({t:'lease', p:enc(prior), s:[step(stored, now, signal).line]});
}

// A few lines write whole numbers the way other JSON producers may: 21600000.0 or 2.16e7.
function numberFormat() {
  const hours = [int(0, 5), int(6, 11), int(12, 40)];
  const text = hours.map(h => [(h * HOUR) + '.0', (h * HOUR).toExponential().replace('e+', 'e')][int(0, 1)]);
  let prior = FRESH;
  const steps = text.map(now => {
    try {
      const r = policy.advanceLease(prior, JSON.parse(now), 'ON');
      prior = r;
      return `[${now},"ON",${JSON.stringify([r.state, r.seen, r.lastSlot, r.expires, r.event, r.allowed])}]`;
    } catch (error) { return `[${now},"ON",${JSON.stringify(refusal(error))}]`; }
  });
  put(`{"t":"lease","fmt":true,"s":[${steps.join(',')}]}`);
}

function leaseKind() {
  for (let i = 0; i < count; i++) {
    trace();
    if (i % 4 === 0) single();
    if (i % 200 === 0) numberFormat();
  }
}

// --------------------------------------------------------- small exhaustive grid

function gridKind() {
  const states = ['new', 'issued', 'off', 'fault', 'expired', 'NEW', null];
  const slots = [-1, 0, 1, STEP - 1, STEP, STEP + 1, 2 * STEP, 4 * STEP, -2];
  const ends = [0, 1, STEP, DAY - 1, DAY, DAY + 1, STEP + DAY, 2 * STEP + DAY, 4 * STEP + DAY];
  const seens = [0, 1, STEP - 1, STEP, STEP + 1, 2 * STEP, DAY - 1, DAY, DAY + 1, STEP + DAY - 1, STEP + DAY,
    2 * STEP + DAY, 4 * STEP + DAY + 5, MAX - DAY, MAX];
  for (const state of states) for (const lastSlot of slots) for (const expires of ends) for (const seen of seens) {
    const prior = {state, seen, expires, lastSlot};
    const edge = (Math.floor(seen / STEP) + 1) * STEP;
    const times = [...new Set([seen - 1, seen, seen + 1, expires - 1, expires, expires + 1, seen + STEP, edge, edge - 1])];
    const steps = [];
    for (const now of times) for (const signal of [null, 'ON', 'OFF']) steps.push(step(prior, now, signal).line);
    emit({t:'lease', grid:true, p:prior, s:steps});
  }
}

// ------------------------------------------------- what can be produced, what is accepted

function reachKind() {
  const H = 72, key = s => [s.state, s.seen, s.lastSlot, s.expires].join('|');
  const reached = new Map([[key(FRESH), FRESH]]), queue = [FRESH];
  while (queue.length) {
    const prior = queue.pop();
    for (let hour = 0; hour <= H; hour++) for (const signal of [null, 'ON', 'OFF']) {
      let r;
      try { r = policy.advanceLease(prior, hour * HOUR, signal); } catch { continue; }
      const next = {state:r.state, seen:r.seen, expires:r.expires, lastSlot:r.lastSlot};
      if (!reached.has(key(next))) { reached.set(key(next), next); queue.push(next); }
    }
  }
  // Every stored state on the same one-hour grid. Accepted means a check at now = seen with no signal does not throw.
  const accepted = new Map(), group = s => s.state + (s.lastSlot === -1 ? ', never issued' : ', lease') +
    (s.lastSlot === -1 ? '' : s.seen >= s.expires ? ', seen at or after the deadline' : ', seen before the deadline');
  let candidates = 0;
  for (const state of ['new', 'issued', 'off', 'fault', 'expired']) for (let seen = 0; seen <= H; seen++)
    for (let slot = -1; slot <= H; slot++) for (let end = 0; end <= H + 24; end++) {
      const s = {state, seen:seen * HOUR, lastSlot:slot === -1 ? -1 : slot * HOUR, expires:end * HOUR};
      candidates++;
      try { policy.advanceLease(s, s.seen, null); accepted.set(key(s), s); } catch { /* refused */ }
    }
  const tally = (states, other) => {
    const groups = {};
    for (const [k, s] of states) if (!other.has(k)) (groups[group(s)] ??= {count:0, example:s}).count++;
    return groups;
  };
  // Does accepting a state that is never produced have any effect? Follow each one
  // through every later sequence of checks on the grid and count permissions.
  const odd = [...accepted.values()].filter(s => !reached.has(key(s)));
  const followed = new Map(odd.map(s => [key(s), s])), line = [...odd];
  let oddChecks = 0, oddAllowed = 0;
  while (line.length) {
    const prior = line.pop();
    for (let hour = 0; hour <= H; hour++) for (const signal of [null, 'ON', 'OFF']) {
      const r = policy.advanceLease(prior, hour * HOUR, signal);
      oddChecks++;
      if (r.allowed) oddAllowed++;
      const next = {state:r.state, seen:r.seen, expires:r.expires, lastSlot:r.lastSlot};
      if (!followed.has(key(next))) { followed.set(key(next), next); line.push(next); }
    }
  }
  const digest = states => createHash('sha256').update([...states.keys()].sort().join('\n')).digest('hex');
  emit({t:'reach', hours:H, oddStatesFollowed:followed.size, oddChecks, oddAllowed,
    producedDigest:digest(reached), acceptedDigest:digest(accepted), candidates, produced:reached.size, accepted:accepted.size,
    producedByState:Object.fromEntries(['new', 'issued', 'off', 'fault', 'expired'].map(state =>
      [state, [...reached.values()].filter(s => s.state === state).length])),
    acceptedNeverProduced:tally(accepted, reached), producedButRefused:tally(reached, accepted)});
}

// ------------------------------------------------ trialSignal, qualifies, issuerAllowed

const BIG = Math.floor(MAX / 100);                      // largest count the rules accept
const floorDiv = (a, b, c) => Number(BigInt(a) * BigInt(b) / BigInt(c));
const ceilDiv = (a, b, c) => Number((BigInt(a) * BigInt(b) + BigInt(c) - 1n) / BigInt(c));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function counts(lean) {
  const shape = rand();
  const eligible = shape < 0.70 ? int(1, 200) : shape < 0.85 ? pick([1, 5, 20, 100, 200]) : shape < 0.93 ? wide(1, BIG) : BIG - int(0, 3);
  const floor15 = floorDiv(eligible, 15, 100);
  const c = rand();
  const cast = lean ? clamp(floor15 + int(1, 3), 0, eligible) : c < 0.5 ? clamp(floor15 + pick([-1, 0, 1, 2]), 0, eligible) :
    c < 0.9 ? wide(0, eligible) : c < 0.95 ? 0 : eligible;
  const need60 = ceilDiv(cast, 60, 100);
  const o = rand();
  const off = lean ? clamp(need60 + int(0, 1), 0, cast) : o < 0.5 ? clamp(need60 + pick([-1, 0, 1]), 0, cast) :
    o < 0.9 ? wide(0, cast) : o < 0.95 ? 0 : cast;
  return {eligible, cast, off};
}

const ROW_DEFECTS = [
  row => { row.cast = row.eligible + 1; }, row => { row.off = row.cast + 1; },
  row => Object.assign(row, {eligible:0, cast:0, off:0}), row => { row.off = -1; },
  row => { row.eligible = BIG + 1; }, row => Object.assign(row, {eligible:BIG, cast:BIG, off:BIG}),
  row => { row[pick(['eligible', 'cast', 'off'])] = pick([11.5, '12', null, undefined, NaN, Infinity, true, [], {}, 2 ** 53, -0.5]); },
  row => { delete row[pick(['eligible', 'cast', 'off', 'day'])]; },
  row => Object.assign(row, {largest:1, previous:'0'.repeat(64), tip:'f'.repeat(64), note:'extra'}),
  row => { row.day = pick([0, -1, 1.5, '3', null, undefined, NaN, true, MAX, 2 ** 53]); }
];
const NOT_ROWS = [null, undefined, 0, 7, 'row', true, [], [1, 100, 20, 12], NaN];

function days() {
  const n = pick([0, 1, 2, 2, 3, 3, 4, 5, 6, 8]), lean = chance(0.45);
  let day = pick([1, 1, 2, int(1, 30000), MAX - int(0, 9)]);
  const rows = Array.from({length:n}, () => ({day:day++, ...counts(lean && chance(0.8))}));
  const r = rand();
  if (r < 0.40) return rows;                                             // well formed
  if (r < 0.46) return pick([null, undefined, 5, 'days', true, {}, {0:rows[0], 1:rows[1], length:2}, {days:rows}]);
  for (let i = int(1, 2); i > 0 && rows.length; i--) {
    const k = int(0, rows.length - 1), d = rand();
    // An earlier defect may have replaced the row with something that is not a row.
    if (d < 0.50) { if (isObject(rows[k])) pick(ROW_DEFECTS)(rows[k]); }
    else if (d < 0.60) rows[k] = pick(NOT_ROWS);
    else if (d < 0.70) for (let j = Math.max(1, k); j < rows.length; j++) if (isObject(rows[j])) rows[j].day++;          // skipped day
    else if (d < 0.78) { if (k > 0 && isObject(rows[k]) && isObject(rows[k - 1])) rows[k].day = rows[k - 1].day; }                 // repeated day
    else if (d < 0.86) rows.reverse();
    else if (d < 0.93) rows.forEach((row, j) => { if (isObject(row)) row.day = j; });                                    // starts at day 0
    else rows.splice(k, 1);
  }
  return rows;
}

function signalKind() {
  for (let i = 0; i < count; i++) {
    const input = wire(days());
    emit({t:'signal', days:enc(input), js:guarded(() => policy.trialSignal(input))});
    if (i % 3 === 0) {
      const row = wire(chance(0.1) ? pick(NOT_ROWS) : (() => { const r = {day:1, ...counts(chance(0.4))}; if (chance(0.3)) pick(ROW_DEFECTS)(r); return r; })());
      emit({t:'qualifies', row:enc(row), js:guarded(() => policy.qualifies(row))});
      const eligible = pick([0, 1, 4, 5, 6, int(0, 300), wide(0, BIG), BIG, BIG + 1, MAX, -5, 2.5, '100', null, undefined, NaN]);
      const fifth = Number.isSafeInteger(eligible) ? Math.floor(eligible / 5) : 3;
      const largest = wire(pick([fifth, fifth + 1, fifth - 1, 0, 1, eligible, -1, 0.5, '1', null, undefined, true, int(0, 80)]));
      const pool = wire(eligible);
      emit({t:'issuer', e:enc(pool), l:enc(largest), js:guarded(() => policy.issuerAllowed(pool, largest))});
    }
    if (i % 250 === 0) {
      // Whole numbers written with a fraction. JSON.parse reads 20.0 as the integer 20.
      const rows = [1, 2].map(day => ({day, eligible:100, cast:20, off:12}));
      const text = JSON.stringify(rows).replace(/:(\d+)/g, ':$1.0');
      put(`{"t":"signal","fmt":true,"days":${text},"js":${JSON.stringify(policy.trialSignal(JSON.parse(text)))}}`);
    }
  }
}

// ---------------------------------------------------------------- coverageFloor

function coverageKind() {
  const LIMIT = Math.floor(MAX / 10000);                // largest tested amount the rule accepts
  const BAD = [-1, 0.5, '95', null, undefined, NaN, Infinity, true, [], {}, 2 ** 53, 1e21];
  for (let i = 0; i < count; i++) {
    const r = rand();
    let tested, total;
    if (r < 0.30) { total = int(0, 2000); tested = int(0, total + 1); }
    else if (r < 0.62) {                                // just at and just below a hundredth
      total = wide(1, pick([1e6, 1e9, 1e12, 1e15, MAX]));
      const n = pick([int(0, 10000), 9500, 9499, 6000, 2000, 10000]);
      tested = ceilDiv(n, total, 10000) - pick([0, 0, 1, 1, 2]);
    }
    else if (r < 0.72) { tested = LIMIT + pick([-2, -1, 0, 1, 2]); total = pick([tested, tested + 1, wide(tested, MAX), MAX, MAX - 1]); }
    else if (r < 0.84) { total = wide(1, MAX); tested = wide(0, Math.min(total, LIMIT + 5)); }
    else if (r < 0.92) { total = pick([0, 1, MAX, MAX - 1, 2 ** 53]); tested = pick([0, 1, total, LIMIT]); }
    else { tested = pick([...BAD, int(0, 100)]); total = pick([...BAD, int(1, 100)]); }
    const [a, b] = [wire(tested), wire(total)];
    emit({t:'coverage', a:enc(a), b:enc(b), js:enc(guarded(() => policy.coverageFloor(a, b)))});
  }
}

// ------------------------------------------------------------------- assessRamp

function rampKind() {
  const NEAR = {overall:[19.999, 20, 59.999, 60, 94.999, 95, 100, 100.1, -1, 0], highest:[94.999, 95, 100, 100.1, -0.1],
    worldwide:[98.999, 99, 100, 101], weakest:[94.999, 95, 99, 100, 88]};
  const ODD = [undefined, null, NaN, Infinity, '95', true, false, [], {}];
  for (let i = 0; i < count; i++) {
    const base = pick([0, 0, 1, int(0, 5000), 20000]), length = pick([180, 180, 180, 180, 179, 181, 200, 1, 2, 0, 90]);
    const good = chance(0.7);
    const reports = Array.from({length}, (_, k) => ({day:base + 1 + k, independent:true,
      overall:good ? pick([95, 96.5, 100]) : pick([60, 75, 95, 20, 59, 96]), highest:good ? pick([95, 99]) : pick([95, 94, 80]),
      allRoutes:true, worldwide:pick([99, 99.5, 100]), weakest:pick([95, 97, 99])}));
    let today = base + length;
    const checks = {seed:true, pilot:true, jurisdictions:true};
    let input = reports, flags = checks;
    for (let m = pick([0, 0, 1, 1, 1, 2, 3]); m > 0; m--) {
      const r = rand(), k = reports.length ? int(0, reports.length - 1) : 0, row = isObject(reports[k]) ? reports[k] : null;
      if (r < 0.30 && row) { const f = pick(Object.keys(NEAR)); row[f] = pick(NEAR[f]); }
      else if (r < 0.42 && row) row[pick(['day', 'independent', 'overall', 'highest', 'allRoutes', 'worldwide', 'weakest'])] = pick(ODD);
      else if (r < 0.48 && row) delete row[pick(['day', 'independent', 'overall', 'highest', 'allRoutes', 'worldwide', 'weakest'])];
      else if (r < 0.54 && row) row.day += pick([1, -1]);
      else if (r < 0.60 && reports.length) reports[k] = pick([null, undefined, 5, 'report', []]);
      else if (r < 0.66 && row) { row.weakest = 100; row.worldwide = 99; }
      else if (r < 0.74) today += pick([1, -1, 0.5, 180]);
      else if (r < 0.80) today = pick([null, undefined, '180', -1, NaN, true]);
      else if (r < 0.90) flags = pick([null, undefined, {}, [], 'yes', {...checks, seed:1}, {...checks, pilot:false}, {...checks, jurisdictions:'true'},
        {seed:true, pilot:true}, {seed:true}, {pilot:true, jurisdictions:true}]);
      else if (r < 0.94) input = pick([null, undefined, 'reports', {length:180}, 180]);
      else if (reports.length) reports.unshift({day:0, independent:false});
    }
    const [a, b, c] = [wire(input), wire(today), wire(flags)];
    emit({t:'ramp', r:enc(a), d:enc(b), c:enc(c), js:guarded(() => { const s = policy.assessRamp(a, b, c); return [s.stage, s.reason]; })});
  }
}

({lease:leaseKind, grid:gridKind, reach:reachKind, signal:signalKind, coverage:coverageKind, ramp:rampKind})[kind]();
put(JSON.stringify({t:'end', lines:written}));
flush();
