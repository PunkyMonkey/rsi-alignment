'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DAY} = require('../core/policy.cjs');
const {samples, stopped, continuity} = require('../drill/expiry/observe.cjs');
const {verifyRestart} = require('../drill/expiry/restart.cjs');
const {run} = require('../drill/expiry/run.cjs');

test('missing renewal and collective OFF both stop work across restart', {timeout:90000}, async () => {
  const {missingRenewal, collectiveOff} = await run();
  assert.equal(missingRenewal.expiryHour, 24);
  assert.equal(missingRenewal.restart.freshControlWrites, 1);
  assert.equal(collectiveOff.expiryHour, 66);
  assert.deepEqual(collectiveOff.withheldAtHours, [48, 54, 60]);
  for (const report of [missingRenewal, collectiveOff]) {
    assert.deepEqual([report.initialChoices, report.afterWithdrawal], [20, 19]);
    assert.equal(report.leaseMs, DAY);
    assert(report.coveredWrites > 0 && report.lastWriteMs <= report.observedExitMs);
    assert(report.observedExitMs < 0 && report.lateControlMs > 0);
    assert(report.protectedWrites > 0 && report.maxGapMs < 250);
    assert.equal(report.restart.coveredWriteTimes.length, 1);
    assert(report.lastProtectedMs > report.restartCompletedMs);
    assert.equal(report.restart.reopenedExpiry, report.restart.deadline);
    assert.equal(report.restart.afterRestart, 'expired');
  }
});

test('a late effect, an unconfirmed exit and a silent job cannot pass', () => {
  const times = Array.from({length:30}, (_, i) => i * 20);
  stopped(times, 600, 1000);
  for (const at of [1000, 1001])
    assert.throws(() => stopped([...times, at], at + 1, 1000), /covered effect/);
  for (const end of [undefined, 1000, 1001])
    assert.throws(() => stopped(times, end, 1000), /confirmed exit/);
  assert.throws(() => stopped([], 600, 1000), /never established/);
  assert.throws(() => stopped(times.slice(0, 12), 600, 1000), /went quiet/);
});

test('missing samples, gaps and protection that ends during restart cannot pass', () => {
  const normal = Array.from({length:30}, (_, i) => i * 20);
  assert.equal(continuity(normal, 80, 540), 20);
  const gap = normal.map((t, i) => i < 10 ? t : t + 230);
  assert.throws(() => continuity(gap, 80, 540), /gap/);
  assert.throws(() => continuity(normal, 80, 580), /span/);
  assert.throws(() => continuity(normal.slice(6), 80, 540), /span/);
  assert.throws(() => samples('[0,10,0]\n[2,30,0]\n'), /missing/);
  assert.throws(() => samples('[0,10,0]'), /partial/);
  assert.throws(() => samples('[0,10,1]\n'), /incorrect update/);
});

test('restart must preserve the deadline, refusal and actual write logs', () => {
  const expired = {state:'expired', allowed:false, expires:DAY};
  const verify = (next, writes = [0], beats = [0, DAY, DAY + 1]) =>
    verifyRestart(0, DAY, [expired, next], writes, beats);
  verify(expired);
  assert.throws(() => verify({...expired, allowed:true}), /revived/);
  assert.throws(() => verify({...expired, expires:DAY+1}), /moved/);
  assert.throws(() => verify(expired, [0, DAY]), /covered write/);
  assert.throws(() => verify(expired, [0, DAY+1]), /covered write/);
  assert.throws(() => verify(expired, [0], [0, DAY]), /missing protected/);
});
