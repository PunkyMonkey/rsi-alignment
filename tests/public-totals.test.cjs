'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {GENESIS, fingerprint, inspect, decision} = require('../reference/tally.cjs');
const {checkpoint} = require('./support/fixtures.cjs');

// Each day qualifies for a pause unless a test changes participation.
function history(...days) {
  let previous = GENESIS;
  return days.map(({cast = 151, largest = 200}, i) => {
    const row = {day:i+1, eligible:1000, cast, off:91, largest, previous};
    row.tip = fingerprint(row);
    previous = row.tip;
    return row;
  });
}

test('a pinned last day cannot replace a missing first or middle day', () => {
  const rows = history({}, {}, {});
  const [first, second, last] = rows;
  const anchor = checkpoint(last);
  assert.equal(decision(rows, anchor, last.day).signal, 'OFF');
  for (const partial of [[second, last], [first, last]]) {
    assert.throws(() => decision(partial, anchor, last.day), /broken chain/);
  }
});

test('a decision needs at least two days ending on the requested UTC day', () => {
  const rows = history({}, {});
  const [first, last] = rows;
  assert.equal(inspect([first], checkpoint(first)), first.tip);
  assert.throws(() => decision([first], checkpoint(first), first.day), /incomplete history/);
  for (const today of [last.day - 1, last.day + 1]) {
    assert.throws(() => decision(rows, checkpoint(last), today), /incomplete history/);
  }
});

test('one issuer may cover exactly 20% but cannot exceed it on any day', () => {
  const rows = history({}, {}, {});
  assert.equal(decision(rows, checkpoint(rows[2]), 3).signal, 'OFF');
  for (const i of [0, 1, 2]) {
    const days = [{}, {}, {}];
    days[i].largest = 201;
    const over = history(...days);
    assert.throws(() => decision(over, checkpoint(over[2]), 3), /issuer concentration/);
  }
});

test('one more participant above 15% completes the pause streak with the same 91 OFF', () => {
  for (const [cast, signal] of [[150, 'ON'], [151, 'OFF']]) {
    const rows = history({}, {cast});
    assert.equal(decision(rows, checkpoint(rows[1]), 2).signal, signal);
  }
});
