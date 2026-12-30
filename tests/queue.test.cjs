'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {dispatch, queueTrial} = require('../scripts/queue.cjs');

test('covered jobs queued under a live lease cannot run at expiry or after provider reopen', () => {
  const day = 86_400_000;
  const rows = queueTrial();
  assert.deepEqual(rows.map(row => row.runMs), [0, day - 1, day, day + 1]);
  assert.deepEqual(rows.map(row => row.reopened), [false, false, false, true]);
  assert.deepEqual(rows.map(row => row.coveredRan), [true, true, false, false]);
  for (const row of rows) {
    assert.equal(row.queuedMs, 0);
    assert.equal(row.expiresMs, day);
    assert.equal(row.protectedRan, true);
  }
});

test('a failed check stops covered work but lets every protected job finish', () => {
  const events = [];
  const queue = [0, 1, 2, 3].map(runMs => ({
    runMs,
    covered: () => events.push('covered' + runMs),
    protected: () => events.push('protected' + runMs)
  }));
  const failure = new Error('witness unavailable');
  assert.throws(() => dispatch(queue, now => {
    events.push('check' + now);
    if (now === 1) throw failure;
    return {allowed: true};
  }), error => error === failure);
  assert.deepEqual(events, [
    'check0', 'protected0', 'covered0', 'check1', 'protected1', 'protected2', 'protected3'
  ]);
});
