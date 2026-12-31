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
  let clock;
  const queue = [0, 1, 2, 3].map(runMs => ({
    runMs,
    covered: () => events.push('covered' + runMs),
    protected() { clock = runMs; events.push('protected' + runMs); }
  }));
  const failure = new Error('witness unavailable');
  assert.throws(() => dispatch(queue, now => {
    events.push('check' + now);
    if (now === 1) throw failure;
    return {allowed: true, expires: 10};
  }, () => clock), error => error === failure);
  assert.deepEqual(events, [
    'protected0', 'check0', 'covered0', 'protected1', 'check1', 'protected2', 'protected3'
  ]);
});

test('a slow protected job leaves no time for covered work at expiry', () => {
  let clock = 99;
  const starts = [], checks = [];
  const queue = [0, 1, 0].map(delay => ({
    runMs: 99,
    protected() { clock += delay; },
    covered() { starts.push(clock); }
  }));
  dispatch(queue, now => {
    checks.push(now);
    return {allowed: now < 100, expires: 100};
  }, () => clock);
  assert.deepEqual(starts, [99]);
  assert.deepEqual(checks, [99, 100, 100]);
});

test('a lease that expires during the check cannot authorize a start', () => {
  let clock = 99;
  const starts = [];
  const pair = {runMs: 99, protected() {}, covered() { starts.push(clock); }};
  dispatch([pair], now => {
    clock = 100;
    return {allowed: now < 100, expires: 100};
  }, () => clock);
  assert.deepEqual(starts, []);
});

test('two protected failures still drain the queue and preserve both errors', () => {
  const ran = [];
  const failures = [new Error('first'), new Error('second')];
  const queue = [0, 1, 2, 3].map(id => ({
    runMs: id,
    protected() {
      ran.push(id);
      if (id < 2) throw failures[id];
    },
    covered() { assert.fail('covered work after failure'); }
  }));
  assert.throws(() => dispatch(queue, () => ({allowed: true, expires: 10}), () => 0), error => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors, failures);
    return true;
  });
  assert.deepEqual(ran, [0, 1, 2, 3]);
  assert.equal(queue.length, 0);
});

test('a protected failure cannot hide a provider error', () => {
  const failures = [new Error('provider'), new Error('protected')];
  const ran = [];
  const queue = [0, 1, 2].map(id => ({
    runMs: id,
    protected() {
      ran.push(id);
      if (id === 1) throw failures[1];
    },
    covered() { assert.fail('covered work after failure'); }
  }));
  assert.throws(() => dispatch(queue, () => { throw failures[0]; }), error => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors, failures);
    return true;
  });
  assert.deepEqual(ran, [0, 1, 2]);
});

test('a clock that steps back within a pair cannot start covered work', () => {
  const starts = [];
  const readings = [5, 4];
  assert.throws(() => dispatch([{
    protected() {},
    covered() { starts.push('ran'); }
  }], () => ({allowed: true, expires: 10}), () => readings.shift()), /invalid start time/);
  assert.deepEqual(starts, []);
});

test('a lease deadline that is not a whole number cannot start covered work', () => {
  const starts = [];
  assert.throws(() => dispatch([{
    protected() {},
    covered() { starts.push('ran'); }
  }], () => ({allowed: true, expires: 10.5}), () => 1), /invalid lease deadline/);
  assert.deepEqual(starts, []);
});

test('an invalid first clock reading cannot start covered work', () => {
  const starts = [];
  assert.throws(() => dispatch([{
    protected() {},
    covered() { starts.push('ran'); }
  }], () => ({allowed: true, expires: 10}), () => -1), /invalid dispatch time/);
  assert.deepEqual(starts, []);
});

test('the default clock refuses covered work once the deadline has passed', () => {
  const starts = [];
  dispatch([{
    protected() {},
    covered() { starts.push('ran'); }
  }], () => ({allowed: true, expires: 1}));
  assert.deepEqual(starts, []);
});

test('only explicit permission with time remaining starts a covered job', () => {
  const starts = [], protectedJobs = [];
  const permissions = [false, 'true', true];
  const queue = permissions.map((_, id) => ({
    runMs: id,
    protected() { protectedJobs.push(id); },
    covered() { starts.push(id); }
  }));
  dispatch(queue, now => ({allowed: permissions[now], expires: 10}),
    () => protectedJobs.at(-1));
  assert.deepEqual(protectedJobs, [0, 1, 2]);
  assert.deepEqual(starts, [2]);
});
