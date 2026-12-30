// A second provider adapter, written from INDUSTRY.md and docs/VERIFICATION.md,
// run against the shipped contract and compared step by step with the
// reference provider. Synthetic data only. No rule or reference code changes.
// See review/claude/adapter/README.md.
//
// RSI_ADAPTER_SEQUENCES and RSI_ADAPTER_SEED change the random comparison.
'use strict';
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const {join, basename, dirname} = require('node:path');
const {readdirSync, statSync, unlinkSync} = require('node:fs');
const {DAY, STEP} = require('../reference/proofs.cjs');
const {fingerprint} = require('../reference/tally.cjs');
const {provider: reference} = require('../reference/provider.cjs');
const {provider: adapter} = require('../review/claude/adapter/provider.cjs');
const {dispatch, queueTrial} = require('../scripts/queue.cjs');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');
const {providerContract} = require('./support/provider-contract.cjs');

providerContract('Independent file adapter', adapter);

// One registry for the tests below. holder11 alternates every day, so odd days
// qualify (12 of 20 OFF) and even days do not (11 of 20). The real history
// never pauses. A pause needs one or two substituted daily records.
const DAYS = 9;
let shared;
function world() {
  if (shared) return shared;
  const f = fixture();
  f.populate(12);
  const rows = [f.records.closeDay(START + DAY)];
  for (let k = 2; k <= DAYS; k++) {
    f.records.edit(...f.edit(11, k - 1, k % 2 ? 'OFF' : 'ON', START + (k - 1) * DAY + 1000));
    rows.push(f.records.closeDay(START + k * DAY));
  }
  assert.deepEqual(rows.map(r => r.off), [12,11,12,11,12,11,12,11,12]);
  const index = now => Math.floor(now / DAY) - rows[0].day + 1; // 1 is the first closed day.
  const record = (row, off, previous) => {
    const next = {...row, off, previous};
    next.tip = fingerprint(next);
    return next;
  };
  // Complete history ending today with the real, never pausing counts.
  const on = now => rows.slice(0, index(now));
  // The same days with two consecutive qualifying counts at the end.
  function off(now) {
    const k = index(now);
    if (k % 2 === 0) return [...rows.slice(0, k - 1), record(rows[k - 1], 12, rows[k - 2].tip)];
    const yesterday = record(rows[k - 2], 12, rows[k - 3].tip);
    return [...rows.slice(0, k - 2), yesterday, record(rows[k - 1], 12, yesterday.tip)];
  }
  return (shared = {f, rows, index, on, off, anchor:checkpoint(rows[0])});
}
after(() => shared?.f.cleanup());

const outcome = fn => {
  try {
    const {allowed, expires, state, event} = fn();
    return {allowed, expires, state, event};
  } catch (error) { return {threw:String(error.message).split('\n')[0]}; }
};
const refused = fn => { try { fn(); return false; } catch { return true; } };

test('creation is exclusive, reopening needs existing state, and a witness is mandatory', () => {
  const {f, anchor, on} = world();
  const now = START + 2 * DAY;
  const path = join(f.dir, 'independent-open.state');
  const witness = f.witness(path);
  const open = (initial, scope = f.scope()) => adapter(path, scope, f.authority, initial, witness);
  assert.throws(() => adapter(path, f.scope(), f.authority, anchor), /witness required/);
  assert.throws(() => open(), /ENOENT/);
  assert.throws(() => open({day:anchor.day, tip:'short'}), /initial anchor/);
  let gate = open(anchor);
  assert.throws(() => open(anchor), /EEXIST/);
  assert.equal(gate.check(now, f.packet(0, now, on(now))).expires, now + DAY);
  gate.close();
  assert.throws(() => gate.check(now + 1), /closed/);
  // Private trial data, and nothing left behind next to the two files.
  const mine = () => readdirSync(dirname(path)).filter(name => name.startsWith(basename(path))).sort();
  assert.deepEqual(mine(), [basename(path), basename(path) + '.intent']);
  for (const file of [path, path + '.intent']) assert.equal(statSync(file).mode & 0o777, 0o600);
  // Another enrollment cannot use this state. The reference opens and refuses at the first check.
  assert.throws(() => open(undefined, f.scope(1)), /wrong enrollment/);
  gate = open();
  assert.deepEqual(outcome(() => gate.check(now + STEP)), {allowed:true, expires:now + DAY, state:'issued', event:'withheld'});
  gate.close();
  // A missing proposal file cannot be replaced by an empty one on reopen.
  unlinkSync(path + '.intent');
  assert.throws(() => open(), /ENOENT/);
});

// The documented queue trial. scripts/queue.cjs fixes the reference provider,
// so the same four dispatches are repeated here for both implementations.
function queueRows(openProvider, name) {
  const {f, anchor, on} = world();
  const start = START + 2 * DAY;
  const path = join(f.dir, name);
  const witness = f.witness(path);
  const open = initial => openProvider(path, f.scope(), f.authority, initial, witness);
  let gate = open(anchor);
  try {
    const issued = gate.check(start, f.packet(0, start, on(start)));
    assert.deepEqual([issued.allowed, issued.expires], [true, start + DAY]);
    const covered = [], guarded = [];
    // As in scripts/queue.cjs: the protected job of each pair moves the simulated
    // clock, and the worker reads that clock before and after the lease check.
    let clock = start;
    const queue = [0, DAY - 1, DAY, DAY + 1].map((runMs, id) => ({id, queuedMs:0, runMs,
      covered:() => covered.push(id), protected() { clock = start + runMs; guarded.push(id); }}));
    let reopened = false;
    return dispatch(queue, now => {
      if (now === start + DAY + 1) {
        gate.close();
        gate = open();
        reopened = true;
      }
      return {...gate.check(now), reopened};
    }, () => clock).map(({jobs, result}) => ({queuedMs:jobs.queuedMs, runMs:jobs.runMs, expiresMs:result.expires - start,
      reopened:result.reopened, coveredRan:covered.includes(jobs.id), protectedRan:guarded.includes(jobs.id)}));
  } finally { gate.close(); }
}

test('jobs queued under a live lease: covered work stops at expiry, protected work continues', () => {
  const rows = queueRows(adapter, 'independent-queue.state');
  assert.deepEqual(rows.map(row => [row.runMs, row.coveredRan, row.protectedRan, row.reopened, row.expiresMs]), [
    [0, true, true, false, DAY], [DAY - 1, true, true, false, DAY],
    [DAY, false, true, false, DAY], [DAY + 1, false, true, true, DAY]]);
  assert.deepEqual(rows, queueRows(reference, 'reference-queue.sqlite'));
  assert.deepEqual(rows, queueTrial());
});

test('an earlier proposal that arrives late and wins is finished instead of blocking every later check', t => {
  const {f, anchor, on} = world();
  const now = START + 2 * DAY;
  const results = {};
  for (const [name, open] of [['adapter', adapter], ['reference', reference]]) {
    const path = join(f.dir, name + '-delayed.state');
    const witness = f.witness(path);
    let mode = 'normal', held;
    const gate = open(path, f.scope(), f.authority, anchor, {...witness, exchange(request) {
      if (request.next !== null && mode === 'hold') { [held, mode] = [request, 'normal']; throw new Error('not delivered yet'); }
      if (request.next !== null && mode === 'race') { mode = 'normal'; witness.exchange(held); }
      return witness.exchange(request);
    }});
    try {
      assert.equal(gate.check(now, f.packet(0, now, on(now))).expires, now + DAY);
      mode = 'hold';
      assert.throws(() => gate.check(now + 1000), /not delivered yet/);
      mode = 'race'; // The first proposal reaches the witness just before the second.
      assert.throws(() => gate.check(now + 2000), /witness mismatch/);
      results[name] = [outcome(() => gate.check(now + 3000)),
        outcome(() => gate.check(now + STEP, f.packet(0, now + STEP, on(now + STEP))))];
    } finally { gate.close(); }
  }
  assert.deepEqual(results.adapter, [
    {allowed:true, expires:now + DAY, state:'issued', event:'withheld'},
    {allowed:true, expires:now + STEP + DAY, state:'issued', event:'renewed'}]);
  // Not asserted, so this test keeps passing if the reference changes.
  t.diagnostic('reference after the same race: ' + JSON.stringify(results.reference));
});

// ---- Random comparison with the reference provider --------------------------

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Evidence that must not verify, each derived from a valid ON packet.
const damage = [
  ['no lab', p => { delete p.lab; }],
  ['no provider', p => { delete p.provider; }],
  ['no evaluator', p => { delete p.evaluator; }],
  ['no auditor', p => { delete p.auditor; }],
  ['no history', p => { delete p.history; }],
  ['no quorum', p => { delete p.quorum; }],
  ['seven seats', p => { p.quorum = p.quorum.slice(1); }],
  ['one seat eight times', p => { p.quorum = Array(8).fill(p.quorum[0]); }],
  ['ninth seat with a bad signature', p => { p.quorum = [...p.quorum, {id:'council9', signature:'bad'}]; }],
  ['lab signs as evaluator', p => { p.evaluator = p.lab; }],
  ['bad auditor signature', p => { p.auditor = {...p.auditor, signature:'bad'}; }],
  ['extra field', p => { p.safetyHold = false; }],
  ['count changed, fingerprint kept', p => { p.history = [...p.history.slice(0, -1), {...p.history.at(-1), off:p.history.at(-1).off + 1}]; }],
  ['count changed, fingerprint recomputed', p => {
    const last = {...p.history.at(-1), off:p.history.at(-1).off - 1};
    last.tip = fingerprint(last);
    p.history = [...p.history.slice(0, -1), last];
  }],
  ['history ends yesterday', p => { p.history = p.history.slice(0, -1); }],
  ['history without its first day', p => { p.history = p.history.slice(1); }],
  ['history as text', p => { p.history = JSON.stringify(p.history); }]
];
const garbage = [{stage:'review'}, 5, 'ON', [], true, {history:[null, null], quorum:[]}];

function sequence(seed, steps, log) {
  const {f, anchor, index, on, off} = world();
  const next = random(seed);
  const pick = list => list[Math.floor(next() * list.length)];
  const sides = [['reference', reference], ['adapter', adapter]].map(([name, open]) => {
    const path = join(f.dir, name + '-' + seed + '.state');
    const base = f.witness(path);
    const witness = {...base, fault:'none', exchange(request) {
      if (witness.fault === 'offline') throw new Error('witness offline');
      if (request.next !== null && witness.fault === 'request lost') { witness.fault = 'none'; throw new Error('request lost'); }
      const reply = base.exchange(request);
      if (request.next !== null && witness.fault === 'reply lost') { witness.fault = 'none'; throw new Error('reply lost'); }
      return reply;
    }};
    const reopen = initial => open(path, f.scope(), f.authority, initial, witness);
    return {name, path, witness, reopen, gate:reopen(anchor)};
  });
  let now = START + (2 + Math.floor(next() * 2)) * DAY + Math.floor(next() * DAY);
  let expires = 0, earlier = null, compared = 0;
  try {
    for (let step = 0; step < steps; step++) {
      // Time. Mostly forward, sometimes to the edges of a slot or of the lease.
      const move = next();
      const slot = Math.floor(now / STEP) * STEP + STEP;
      let moved;
      if (move < 0.10) moved = 'same time';
      else if (move < 0.20) { now += 1; moved = '+1 ms'; }
      else if (move < 0.45) { const ms = 1 + Math.floor(next() * 90 * 60000); now += ms; moved = '+' + ms + ' ms'; }
      else if (move < 0.60) { now = slot; moved = 'next slot'; }
      else if (move < 0.65) { now = slot - 1; moved = '1 ms before the next slot'; }
      else if (move < 0.73 && expires > now) { now = expires - 1; moved = '1 ms before expiry'; }
      else if (move < 0.81 && expires > now) { now = expires; moved = 'at expiry'; }
      else if (move < 0.84 && expires > now) { now = expires + 1; moved = '1 ms after expiry'; }
      else if (move < 0.96) { const ms = (1 + Math.floor(next() * 9)) * 3600000; now += ms; moved = '+' + ms + ' ms'; }
      else { const ms = next() < 0.5 ? 1 : 3600000; now -= ms; moved = '-' + ms + ' ms'; }

      // Evidence.
      const kind = next();
      const today = index(now);
      let packet, evidence;
      const valid = () => f.packet(0, now, on(now));
      if (kind < 0.25 || today < 2 || today > DAYS) evidence = 'none';
      else if (kind < 0.60) { packet = valid(); earlier = packet; evidence = 'valid ON'; }
      else if (kind < 0.68 && earlier) { packet = earlier; evidence = 'earlier ON packet'; }
      else if (kind < 0.73) { packet = f.packet(1, now, on(now)); evidence = 'ON for the other provider'; }
      else if (kind < 0.79) { packet = f.packet(0, now, off(now)); evidence = 'OFF'; }
      else if (kind < 0.95) {
        const [label, change] = pick(damage);
        packet = valid();
        change(packet);
        evidence = label;
      } else { packet = pick(garbage); evidence = 'not evidence: ' + JSON.stringify(packet); }

      // The harness itself: restart both, or disturb both witnesses for this step.
      const restart = next() < 0.10;
      const fault = pick(['none','none','none','none','none','none','none','none','offline','request lost','reply lost']);
      const results = sides.map(side => {
        if (restart) { side.gate.close(); side.gate = side.reopen(); }
        side.witness.fault = fault;
        const result = outcome(() => side.gate.check(now, packet));
        side.witness.fault = 'none';
        return result;
      });
      log.push('step ' + step + ': ' + moved + ', ' + evidence + (restart ? ', reopened' : '') +
        (fault === 'none' ? '' : ', witness ' + fault) + ' -> ' + JSON.stringify(results[0]));
      const [expected, actual] = results;
      if (expected.threw === undefined || actual.threw === undefined) {
        assert.deepEqual(actual, expected, 'seed ' + seed + ' diverged\n' + log.slice(-8).join('\n') +
          '\nadapter: ' + JSON.stringify(actual));
      }
      if (expected.threw === undefined) expires = expected.expires;
      compared++;
    }
  } finally {
    for (const side of sides) side.gate.close();
  }
  // No lock or temporary file survives a finished check.
  const left = readdirSync(f.dir).filter(name => name.startsWith('adapter-' + seed + '.')).sort();
  assert.deepEqual(left, ['adapter-' + seed + '.state', 'adapter-' + seed + '.state.intent']);
  return compared;
}

test('the adapter and the reference agree on every step of random lease histories', t => {
  const sequences = Number(process.env.RSI_ADAPTER_SEQUENCES ?? 12);
  const first = Number(process.env.RSI_ADAPTER_SEED ?? 20270101);
  assert(Number.isSafeInteger(sequences) && sequences > 0 && Number.isSafeInteger(first));
  let steps = 0;
  const seen = new Map();
  for (let i = 0; i < sequences; i++) {
    const log = [];
    steps += sequence(first + i, 30, log);
    for (const line of log) {
      const result = JSON.parse(line.slice(line.lastIndexOf(' -> ') + 4));
      const key = result.threw ? 'refused with an error' : result.state + ' / ' + result.event;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  t.diagnostic(sequences + ' sequences from seed ' + first + ', ' + steps + ' steps compared, no disagreement');
  t.diagnostic('outcomes: ' + [...seen].sort().map(([k, n]) => k + ' ' + n).join(', '));
  // The comparison is only worth something if it reached every state.
  for (const state of ['new','issued','off','expired','fault']) {
    assert([...seen.keys()].some(key => key.startsWith(state + ' /')), 'no sequence reached ' + state);
  }
  for (const event of ['renewed','already-applied','withheld']) {
    assert([...seen.keys()].some(key => key.endsWith('/ ' + event)), 'no sequence produced ' + event);
  }
  assert(seen.has('refused with an error'));
});
