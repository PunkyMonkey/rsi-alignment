// PROPOSAL ONLY. Not part of trial-v1. Synthetic data. Global activation stays
// locked. A human decision is required before any of this is used.
// Nothing in core/, reference/, demo/, scripts/ or tests/ loads this file.
//
// daily-v2 is a candidate public record that can say "this day could not be
// counted" and continue the next day. See unavailable-day.md next to this file.
// The two thresholds and the issuer cap are read from the trial policy.
// This file changes none of them and no lease rule.
'use strict';
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {qualifies, issuerAllowed} = require('../../../core/policy.cjs');

const TAG = 'daily-v2'; // Its own domain, so a v2 record is never a v1 record.
const GENESIS = '0'.repeat(64);
// A closed list. Each reason needs its own evidence. See the paper.
const REASONS = Object.freeze(['empty-pool', 'issuer-cap', 'issuer-mandate', 'missed-cutoff',
  'disputed-eligibility', 'counter-disagreement', 'storage-or-witness']);
// How an unavailable day meets the rule "two consecutive qualifying counts".
//   interrupt   it breaks the streak
//   skip        it is passed over, however long the gap
//   bounded     it is passed over while at most maxGap unavailable days lie between
//   presume     it breaks the streak, and a qualifying count right after it
//               gives no ON. It withholds renewal and never confirms a pause.
const STREAKS = Object.freeze(['interrupt', 'skip', 'bounded', 'presume']);

const natural = n => Number.isSafeInteger(n) && n >= 0;
const hash64 = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const exact = (obj, keys) => obj !== null && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

const COUNTED = ['kind', 'day', 'eligible', 'cast', 'off', 'largest', 'previous', 'tip'];
const UNAVAILABLE = ['kind', 'day', 'reason', 'evidence', 'previous', 'tip'];

function fingerprint(r) {
  return r.kind === 'unavailable' ?
    digest([TAG, 'unavailable', r.day, r.reason, r.evidence, r.previous]) :
    digest([TAG, 'counted', r.day, r.eligible, r.cast, r.off, r.largest, r.previous]);
}

// Builders do not validate. inspect() does.
function counted(day, {eligible, cast, off, largest}, previous = GENESIS) {
  const record = {kind:'counted', day, eligible, cast, off, largest, previous};
  record.tip = fingerprint(record);
  return record;
}

// evidence is a SHA-256 commitment to what the registry keeps privately for
// that day. The record itself carries no counts.
function unavailable(day, reason, evidence, previous = GENESIS) {
  const record = {kind:'unavailable', day, reason, evidence, previous};
  record.tip = fingerprint(record);
  return record;
}

// Check a complete history against a separately retained checkpoint. Every UTC
// day has exactly one record. A missed day is published as unavailable.
function inspect(records, anchor) {
  assert(Array.isArray(records) && records.length > 0, 'missing daily records');
  assert(exact(anchor, ['day', 'tip']) && natural(anchor.day), 'checkpoint');
  let previous = GENESIS;
  let day = records[0]?.day;
  let pinned = false;
  for (const r of records) {
    assert(r !== null && typeof r === 'object' && ['counted', 'unavailable'].includes(r.kind), 'unknown record kind');
    if (r.kind === 'unavailable') {
      assert(exact(r, UNAVAILABLE), 'an unavailable day carries a reason and a commitment, never counts');
      assert(natural(r.day) && REASONS.includes(r.reason) && hash64(r.evidence), 'invalid unavailable record');
    } else {
      assert(exact(r, COUNTED), 'unexpected aggregate fields');
      assert([r.day, r.eligible, r.cast, r.off, r.largest].every(natural), 'invalid tally');
      assert(r.eligible <= Number.MAX_SAFE_INTEGER / 100 && r.off <= r.cast && r.cast <= r.eligible &&
        r.largest <= r.eligible && (r.eligible === 0) === (r.largest === 0), 'inconsistent tally');
    }
    assert(r.day === day++ && r.previous === previous && r.tip === fingerprint(r), 'broken chain');
    if (r.day === anchor.day && r.tip === anchor.tip) pinned = true;
    previous = r.tip;
  }
  assert(pinned, 'missing checkpoint');
  return previous;
}

// Q: counted and meets both thresholds. N: counted and does not. U: unavailable.
const classes = records => records.map(r => r.kind === 'unavailable' ? 'U' : qualifies(r) ? 'Q' : 'N');

// Has a pause been confirmed anywhere in the history? It latches, as in trial-v1.
function confirmed(days, streak, maxGap) {
  let last = null, gap = 0;
  for (const c of days) {
    if (c === 'U') { gap++; continue; }
    const bridged = streak === 'skip' || (streak === 'bounded' && gap <= maxGap) || gap === 0;
    if (c === 'Q' && last === 'Q' && bridged) return true;
    last = c;
    gap = 0;
  }
  return false;
}

// The signal for today. null means no valid authorization: pass null to the
// lease rules, exactly as for missing evidence. It never extends a lease.
// With no unavailable day this returns what reference/tally.cjs decision()
// returns, and refuses whatever it refuses.
function decide(records, anchor, today, {streak, maxGap} = {}) {
  assert(STREAKS.includes(streak), 'choose how an unavailable day meets the two-count rule');
  assert(streak !== 'bounded' || natural(maxGap), 'bounded needs a whole number of days');
  const tip = inspect(records, anchor);
  assert(records.at(-1).day === today && records.length >= 2, 'incomplete history');
  assert(records[0].day >= 1, 'incomplete decision');
  for (const r of records) {
    // Such a day must be published as unavailable. Counts are never dropped or capped here.
    assert(r.kind === 'unavailable' || issuerAllowed(r.eligible, r.largest), 'issuer concentration or empty pool');
  }
  const days = classes(records);
  const result = (signal, basis) => ({day:today, tip, signal, basis});
  if (confirmed(days, streak, maxGap)) return result('OFF', 'two qualifying counts');
  if (days.at(-1) === 'U') return result(null, 'today is unavailable');
  if (days.filter(c => c !== 'U').length < 2) return result(null, 'fewer than two counted days');
  if (streak === 'presume' && days.at(-1) === 'Q' && days.at(-2) === 'U') {
    return result(null, 'a qualifying count follows an unavailable day');
  }
  return result('ON', 'no confirmed pause');
}

module.exports = {TAG, GENESIS, REASONS, STREAKS, fingerprint, counted, unavailable, inspect, classes, decide};
