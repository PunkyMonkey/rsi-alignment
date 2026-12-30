// PROPOSAL ONLY. Not part of trial-v1. Synthetic data. Global activation stays
// locked. A human decision is required before any of this is used.
//
// Run with: node --test review/claude/proposals/daily-v2.test.cjs
// This file lives outside tests/ on purpose. The shared checklist does not run it.
// It reads core/ and reference/ and changes neither.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, existsSync} = require('node:fs');
const {join, resolve, dirname} = require('node:path');
const policy = require('../../../core/policy.cjs');
const vectors = require('../../../core/vectors.json');
const tally = require('../../../reference/tally.cjs');
const v2 = require('./daily-v2.cjs');

const BOUND = 2; // Example value for the bounded choice. Not a recommendation.
const choices = [
  ['interrupt', {streak:'interrupt'}],
  ['skip', {streak:'skip'}],
  ['bounded', {streak:'bounded', maxGap:BOUND}],
  ['presume', {streak:'presume'}]
];
const EVIDENCE = 'e'.repeat(64);
// Q meets both thresholds: 12 of 20 OFF among 100 eligible. N does not: 11 of 20.
const Q = {eligible:100, cast:20, off:12, largest:17};
const N = {eligible:100, cast:20, off:11, largest:17};
const U = reason => ({reason});

// Link a list of days into a v2 history, starting on UTC day 1.
function history(days, first = 1) {
  const records = [];
  for (const [i, d] of days.entries()) {
    const previous = records.at(-1)?.tip ?? v2.GENESIS;
    records.push(d.reason ? v2.unavailable(first + i, d.reason, EVIDENCE, previous) : v2.counted(first + i, d, previous));
  }
  return records;
}
const anchorOf = records => ({day:records[0].day, tip:records[0].tip});
function outcome(fn) {
  try { return fn().signal ?? 'NONE'; }
  catch (error) {
    if (!(error instanceof assert.AssertionError || error instanceof TypeError)) throw error;
    return 'REJECT';
  }
}
const decideV2 = (records, anchor, today, options) => outcome(() => v2.decide(records, anchor, today, options));

test('with no unavailable day, every decision example in core/vectors.json gives the trial-v1 result', () => {
  assert.equal(vectors.version, 'trial-v1');
  for (const vector of vectors.decisions) {
    const plain = vector.days.map(([day, eligible, cast, off]) => ({day, eligible, cast, off}));
    assert.equal(policy.trialSignal(plain), vector.result, vector.case);
    const records = [];
    for (const [day, eligible, cast, off] of vector.days) {
      records.push(v2.counted(day, {eligible, cast, off, largest:20}, records.at(-1)?.tip ?? v2.GENESIS));
    }
    // trial-v1 refuses to decide on PENDING. So does the prototype.
    const expected = vector.result === 'PENDING' ? 'REJECT' : vector.result;
    for (const [name, options] of choices) {
      assert.equal(decideV2(records, anchorOf(records), records.at(-1).day, options), expected, vector.case + ' / ' + name);
    }
  }
});

// Deterministic generator, so a failure can be replayed from its seed.
function random(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const int = n => Math.floor(next() * n);
  return {next, int, pick: list => list[int(list.length)], chance: p => next() < p};
}

// One logical history, built twice: as daily-v1 rows and as daily-v2 counted
// records. The same defect is applied to both.
function pair(r) {
  const BIG = Math.floor(Number.MAX_SAFE_INTEGER / 100);
  const clamp = (n, low, high) => Math.min(Math.max(n, low), high);
  const count = r.pick([1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 5, 6]);
  let day = r.pick([0, 1, 1, 1, 1, 2, 2, 7, 7, 20819, 20820, 20821]);
  const rows = [];
  for (let i = 0; i < count; i++) {
    const eligible = r.pick([5, 10, 20, 100, 100, 100, 137, 200, 1 + r.int(200), BIG, BIG - 1]);
    const floor = Math.floor(eligible * 15 / 100);
    // Stay close to the two thresholds and the issuer cap, on both sides.
    const cast = clamp(r.pick([floor - 1, floor, floor + 1, floor + 1, floor + 2, floor + 2, r.int(eligible + 1)]), 0, eligible);
    const need = Math.ceil(cast * 3 / 5);
    const off = clamp(r.pick([need - 1, need, need, need, need + 1, need + 1, cast, 0, r.int(cast + 1)]), 0, cast);
    const cap = Math.floor(eligible / 5);
    const largest = clamp(r.chance(0.06) ? r.pick([cap + 1, eligible]) : r.pick([cap, cap, cap, cap - 1, 1]), 1, eligible);
    rows.push({day, eligible, cast, off, largest});
    day += r.chance(0.03) ? r.pick([0, 2]) : 1; // repeated or skipped day
  }
  const kind = r.chance(0.3) ? r.pick(['cast above eligible', 'off above cast', 'empty pool', 'pool too large',
    'largest above eligible', 'no largest issuer', 'fraction', 'text', 'negative', 'extra field', 'missing field',
    'row is null', 'broken link', 'relinked', 'wrong tip', 'checkpoint tip', 'checkpoint day', 'checkpoint shape',
    'today ahead', 'today behind']) : 'none';
  const k = r.int(rows.length);
  const row = rows[k];
  if (kind === 'cast above eligible') row.cast = row.eligible + 1;
  if (kind === 'off above cast') row.off = row.cast + 1;
  if (kind === 'empty pool') Object.assign(row, {eligible:0, cast:0, off:0, largest:0});
  if (kind === 'pool too large') row.eligible = BIG + 1;
  if (kind === 'largest above eligible') row.largest = row.eligible + 1;
  if (kind === 'no largest issuer') row.largest = 0;
  if (kind === 'fraction') row.off += 0.5;
  if (kind === 'text') row.cast = String(row.cast);
  if (kind === 'negative') row.off = -1;

  const other = 'a'.repeat(64);
  function build(make, fingerprint) {
    const chain = [];
    for (const logical of rows) chain.push(make(logical, chain.at(-1)?.tip ?? tally.GENESIS));
    const anchor = {day:chain[k].day, tip:chain[k].tip};
    if (kind === 'extra field') chain[k].extra = 1;
    if (kind === 'missing field') delete chain[k].off;
    if (kind === 'row is null') chain[k] = null;
    if (kind === 'broken link') chain[k].previous = other;
    if (kind === 'relinked') { chain[k].previous = other; chain[k].tip = fingerprint(chain[k]); }
    if (kind === 'wrong tip') chain[k].tip = other;
    if (kind === 'checkpoint tip') anchor.tip = other;
    if (kind === 'checkpoint day') anchor.day += 1;
    if (kind === 'checkpoint shape') anchor.extra = 1;
    return {chain, anchor};
  }
  const last = rows.at(-1).day;
  const today = kind === 'today ahead' ? last + 1 : kind === 'today behind' ? last - 1 : last;
  const one = build((logical, previous) => {
    const record = {...logical, previous};
    record.tip = tally.fingerprint(record);
    return record;
  }, tally.fingerprint);
  const two = build((logical, previous) => v2.counted(logical.day, logical, previous), v2.fingerprint);
  return {kind, today, one, two};
}

test('with no unavailable day, 5,000 random histories agree with reference/tally.cjs decision()', () => {
  const r = random(20270101);
  const seen = {ON:0, OFF:0, REJECT:0};
  const kinds = new Set();
  for (let i = 0; i < 5000; i++) {
    const {kind, today, one, two} = pair(r);
    kinds.add(kind);
    const expected = outcome(() => tally.decision(one.chain, one.anchor, today));
    seen[expected]++;
    for (const [name, options] of choices) {
      const actual = decideV2(two.chain, two.anchor, today, options);
      assert.equal(actual, expected, 'case ' + i + ' (' + kind + ', ' + name + '): ' + JSON.stringify(one.chain));
    }
  }
  console.log('  5,000 histories x 4 streak choices: ' + seen.ON + ' ON, ' + seen.OFF + ' OFF, ' + seen.REJECT +
    ' refused by both. ' + kinds.size + ' kinds of input. No disagreement.');
  assert(seen.ON > 800 && seen.OFF > 500 && seen.REJECT > 1000 && kinds.size === 21, 'the generator lost coverage');
});

test('a daily-v2 record cannot be mistaken for a daily-v1 record', () => {
  const records = history([N, Q]);
  const rows = [];
  for (const record of records) {
    const {kind, tip, ...plain} = record;
    const row = {...plain, previous:rows.at(-1)?.tip ?? tally.GENESIS};
    row.tip = tally.fingerprint(row);
    rows.push(row);
  }
  assert.notEqual(records[0].tip, rows[0].tip); // same numbers, different domain
  assert.equal(tally.decision(rows, {day:1, tip:rows[0].tip}, 2).signal, 'ON');
  assert.equal(v2.decide(records, anchorOf(records), 2, {streak:'interrupt'}).signal, 'ON');
  assert.throws(() => tally.inspect(records, anchorOf(records)), /unexpected aggregate fields/);
  assert.throws(() => v2.inspect(rows, {day:1, tip:rows[0].tip}), /unknown record kind/);
  // A v1 row dressed up with a kind still fails its fingerprint.
  assert.throws(() => v2.inspect(rows.map(row => ({kind:'counted', ...row})), {day:1, tip:rows[0].tip}), /broken chain/);
});

test('an unavailable day has a known reason and a commitment, no counts, and stays in the chain', () => {
  const records = history([N, U('missed-cutoff'), N]);
  const anchor = anchorOf(records);
  assert.equal(v2.inspect(records, anchor), records[2].tip);
  assert.deepEqual(Object.keys(records[1]).sort(), ['day','evidence','kind','previous','reason','tip']);
  const bad = change => {
    const copy = records.map(record => ({...record}));
    change(copy);
    return () => v2.inspect(copy, anchor);
  };
  assert.throws(bad(c => { c[1].cast = 0; }), /never counts/);
  assert.throws(bad(c => { c[1].reason = 'because'; c[1].tip = v2.fingerprint(c[1]); }), /invalid unavailable record/);
  assert.throws(bad(c => { c[1].evidence = 'none'; c[1].tip = v2.fingerprint(c[1]); }), /invalid unavailable record/);
  assert.throws(bad(c => { c[1].reason = 'issuer-cap'; }), /broken chain/); // the reason is covered by the fingerprint
  assert.throws(bad(c => { c.splice(1, 1); }), /broken chain/); // a day cannot be left out
  assert.throws(bad(c => { c[1] = {...c[2], day:2}; }), /broken chain/);
  // A day over the cap or with an empty pool cannot be published as counted.
  const over = history([N, {eligible:105, cast:20, off:11, largest:22}]);
  const empty = history([{eligible:0, cast:0, off:0, largest:0}, N, N]);
  for (const [, options] of choices) {
    assert.throws(() => v2.decide(over, anchorOf(over), 2, options), /issuer concentration or empty pool/);
    assert.throws(() => v2.decide(empty, anchorOf(empty), 3, options), /issuer concentration or empty pool/);
  }
  assert.throws(() => v2.decide(records, anchor, 3), /choose how an unavailable day/);
  assert.throws(() => v2.decide(records, anchor, 3, {streak:'bounded'}), /whole number/);
});

// The proposal's stated semantics. One row per scenario, one expected column
// per streak choice: interrupt, skip, bounded, presume. The result is listed
// for each day in turn. "--" means no signal that day, so no renewal.
const thirty = Array(30).fill(U('disputed-eligibility'));
const scenarios = [
  ['Empty first day, then two ordinary days', [U('empty-pool'), N, N],
    '-- -- ON', '-- -- ON', '-- -- ON', '-- -- ON'],
  ['Empty first day, then two qualifying days', [U('empty-pool'), Q, Q],
    '-- -- OFF', '-- -- OFF', '-- -- OFF', '-- -- OFF'],
  ['One day over the issuer cap', [N, N, U('issuer-cap'), N, N],
    '-- ON -- ON ON', '-- ON -- ON ON', '-- ON -- ON ON', '-- ON -- ON ON'],
  ['A missed cutoff', [N, N, U('missed-cutoff'), N],
    '-- ON -- ON', '-- ON -- ON', '-- ON -- ON', '-- ON -- ON'],
  ['Unavailable today', [N, N, U('storage-or-witness')],
    '-- ON --', '-- ON --', '-- ON --', '-- ON --'],
  ['A confirmed pause, then an unavailable day', [N, Q, Q, U('missed-cutoff'), N],
    '-- ON OFF OFF OFF', '-- ON OFF OFF OFF', '-- ON OFF OFF OFF', '-- ON OFF OFF OFF'],
  ['A disputed day between two qualifying counts', [N, N, Q, U('disputed-eligibility'), Q],
    '-- ON ON -- ON', '-- ON ON -- OFF', '-- ON ON -- OFF', '-- ON ON -- --'],
  ['The same, then a third qualifying count', [N, N, Q, U('disputed-eligibility'), Q, Q],
    '-- ON ON -- ON OFF', '-- ON ON -- OFF OFF', '-- ON ON -- OFF OFF', '-- ON ON -- -- OFF'],
  ['The same, then an ordinary count instead', [N, N, Q, U('disputed-eligibility'), Q, N],
    '-- ON ON -- ON ON', '-- ON ON -- OFF OFF', '-- ON ON -- OFF OFF', '-- ON ON -- -- ON'],
  ['Three unavailable days between two qualifying counts', [N, N, Q, U('issuer-mandate'), U('issuer-mandate'), U('issuer-mandate'), Q],
    '-- ON ON -- -- -- ON', '-- ON ON -- -- -- OFF', '-- ON ON -- -- -- ON', '-- ON ON 4x --'],
  ['Every second day unavailable, 60% OFF at every count', [N, N, Q, U('issuer-cap'), Q, U('issuer-cap'), Q, U('issuer-cap'), Q, U('issuer-cap')],
    '-- ON ON -- ON -- ON -- ON --', '-- ON ON -- 6x OFF', '-- ON ON -- 6x OFF', '-- ON ON 7x --'],
  ['A qualifying count, thirty unavailable days, a qualifying count', [N, N, Q, ...thirty, Q],
    '-- ON ON 30x -- ON', '-- ON ON 30x -- OFF', '-- ON ON 30x -- ON', '-- ON ON 31x --']
];

// Collapse a run of four or more equal entries, so thirty days fit in a cell.
function compress(list) {
  const out = [];
  for (let i = 0; i < list.length;) {
    let j = i;
    while (list[j] === list[i]) j++;
    out.push(j - i >= 4 ? (j - i) + 'x ' + list[i] : Array(j - i).fill(list[i]).join(' '));
    i = j;
  }
  return out.join(' ');
}
// The signal on each day in turn, as that day's history would give it.
function daily(days, options) {
  const records = history(days);
  return compress(records.map((_, i) => {
    const signal = decideV2(records.slice(0, i + 1), anchorOf(records), i + 1, options);
    return signal === 'ON' || signal === 'OFF' ? signal : '--';
  }));
}
const letters = days => compress(days.map(d => d.reason ? 'U' : d === Q ? 'Q' : 'N'));
function table() {
  const lines = ['| Scenario | Days | interrupt | skip | bounded (' + BOUND + ') | presume |', '|---|---|---|---|---|---|'];
  for (const [name, days] of scenarios) {
    lines.push('| ' + [name, letters(days), ...choices.map(([, options]) => daily(days, options))].join(' | ') + ' |');
  }
  return lines.join('\n');
}

test('each streak choice gives the stated result in every scenario', () => {
  for (const [name, days, ...expected] of scenarios) {
    for (const [i, [choice, options]] of choices.entries()) {
      assert.equal(daily(days, options), expected[i], name + ' / ' + choice);
    }
  }
  console.log(table());
});

test('the paper shows the same scenario table and its local links resolve', () => {
  const file = join(__dirname, 'unavailable-day.md');
  const paper = readFileSync(file, 'utf8');
  assert(paper.includes(table()), 'unavailable-day.md does not contain the table printed by this test');
  for (const [, url] of paper.matchAll(/\]\(([^)]+)\)/g)) {
    if (url.startsWith('https://')) continue;
    const [relative, fragment] = url.split('#');
    const path = relative ? resolve(dirname(file), relative) : file;
    assert(existsSync(path), 'broken link ' + url);
    if (fragment) {
      const headings = [...readFileSync(path, 'utf8').matchAll(/^#+ (.+)$/gm)].map(([, s]) =>
        s.toLowerCase().replace(/[^a-z0-9_ -]/g, '').replaceAll(' ', '-'));
      assert(headings.includes(fragment), 'missing heading ' + url);
    }
  }
});

test('thirty days of alternating unavailability: who gets ON, and who gets a pause', () => {
  const days = [N, N];
  for (let i = 0; i < 15; i++) days.push(Q, U('issuer-cap'));
  const records = history(days);
  const tallyOf = options => {
    const signals = records.map((_, i) => decideV2(records.slice(0, i + 1), anchorOf(records), i + 1, options)).slice(2);
    return [signals.filter(s => s === 'ON').length, signals.indexOf('OFF') + 1];
  };
  // [days with ON out of the 30, first day of the 30 with OFF or 0 for never]
  assert.deepEqual(tallyOf({streak:'interrupt'}), [15, 0]);
  assert.deepEqual(tallyOf({streak:'skip'}), [1, 3]);
  assert.deepEqual(tallyOf({streak:'bounded', maxGap:BOUND}), [1, 3]);
  assert.deepEqual(tallyOf({streak:'presume'}), [1, 0]);
});

test('an unavailable day gives a provider nothing to renew with, and the lease ends at 18:00', () => {
  const {HOUR, DAY, advanceLease} = policy;
  const records = history([N, N, U('missed-cutoff'), N]);
  const signal = day => v2.decide(records.slice(0, day), anchorOf(records), day, {streak:'interrupt'}).signal;
  assert.deepEqual([signal(2), signal(3), signal(4)], ['ON', null, 'ON']);
  // Day 2 is counted. The provider renews at every six-hour slot.
  let lease = {state:'new', seen:0, expires:0, lastSlot:-1};
  for (const hour of [0, 6, 12, 18]) lease = advanceLease(lease, 2 * DAY + hour * HOUR, signal(2));
  assert.deepEqual([lease.state, lease.expires], ['issued', 3 * DAY + 18 * HOUR]);
  // Day 3 is unavailable. null is what an adapter passes for missing evidence.
  for (const hour of [0, 6, 12]) {
    lease = advanceLease(lease, 3 * DAY + hour * HOUR, signal(3));
    assert.deepEqual([lease.event, lease.allowed, lease.expires], ['withheld', true, 3 * DAY + 18 * HOUR]);
  }
  lease = advanceLease(lease, 3 * DAY + 18 * HOUR, signal(3));
  assert.deepEqual([lease.state, lease.allowed], ['expired', false]);
  // Day 4 is counted again and the record says ON. In trial-v1 an expired
  // lease is final, so the record resuming does not bring this lease back.
  lease = advanceLease(lease, 4 * DAY, signal(4));
  assert.deepEqual([lease.state, lease.allowed], ['expired', false]);
});
