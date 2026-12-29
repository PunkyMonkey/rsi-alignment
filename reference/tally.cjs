'use strict';
const assert = require('node:assert/strict');
const {digest, exact, natural} = require('./proofs.cjs');

const GENESIS = '0'.repeat(64);
const columns = ['day', 'eligible', 'cast', 'off', 'largest', 'previous'];
function fingerprint(row) {
  return digest(['daily-v1', ...columns.map(k => row[k])]);
}

// Check a complete public history against a separately retained checkpoint.
// The hash by itself cannot authenticate an untrusted database or a new tip.
function inspect(rows, anchor) {
  assert(Array.isArray(rows) && rows.length > 0, 'missing daily totals');
  assert(exact(anchor, ['day','tip']) && natural(anchor.day), 'checkpoint');
  let previous = GENESIS;
  let day = rows[0].day;
  let pinned = false;
  for (const r of rows) {
    assert(exact(r, [...columns, 'tip']), 'unexpected aggregate fields');
    assert([r.day, r.eligible, r.cast, r.off, r.largest].every(natural), 'invalid tally');
    assert(r.eligible <= Number.MAX_SAFE_INTEGER / 100 && r.off <= r.cast &&
      r.cast <= r.eligible && r.largest <= r.eligible && (r.eligible === 0) === (r.largest === 0),
      'inconsistent tally');
    assert(r.day === day++ && r.previous === previous && r.tip === fingerprint(r), 'broken chain');
    if (r.day === anchor.day && r.tip === anchor.tip) pinned = true;
    previous = r.tip;
  }
  assert(pinned, 'missing checkpoint');
  return previous;
}

// Start from an assumed ON in this isolated exercise. Any earlier confirmed
// pause latches for the entire history. There is no automatic restart path.
function decision(rows, anchor, today) {
  const tip = inspect(rows, anchor);
  assert(rows.at(-1).day === today && rows.length >= 2, 'incomplete history');
  let previousOff = false;
  let paused = false;
  for (const {eligible, cast, off, largest} of rows) {
    assert(eligible > 0 && largest * 5 <= eligible, 'issuer concentration or empty pool');
    const qualifies = 100 * cast > 15 * eligible && 100 * off >= 60 * cast;
    paused ||= previousOff && qualifies;
    previousOff = qualifies;
  }
  return {day: today, tip, signal: paused ? 'OFF' : 'ON'};
}
module.exports = {GENESIS, fingerprint, inspect, decision};
