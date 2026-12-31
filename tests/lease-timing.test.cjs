'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {DAY, HOUR, STEP} = require('../core/policy.cjs');
const {provider} = require('../reference/provider.cjs');
const {dispatch} = require('../scripts/queue.cjs');
const {fixture, START, checkpoint} = require('./support/fixtures.cjs');

const midnight = START + 3 * DAY;
for (const [offset, confirmationHour, delay] of [
  [-1, 24, 42 * HOUR + 1],
  [ 1, 48, 66 * HOUR - 1]
]) {
  test(`both thresholds reached 1 ms ${offset < 0 ? 'before' : 'after'} midnight UTC`, t => {
    const f = fixture();
    let gate;
    t.after(() => {
      try { gate?.close(); } finally { f.cleanup(); }
    });

    // Four of 30 participate, two OFF. One more OFF crosses both thresholds.
    for (let i = 0; i < 30; i++) f.records.enroll(...f.credential(i));
    for (let i = 0; i < 4; i++) f.records.edit(...f.edit(i, 0, i < 2 ? 'OFF' : 'ON'));
    const first = f.records.closeDay(START + DAY);
    const path = join(f.dir, 'timing.sqlite');
    gate = provider(path, f.scope(), f.authority, checkpoint(first), f.witness(path));

    const change = midnight + offset;
    const confirmed = midnight + confirmationHour * HOUR;
    const expiry = change + delay;
    assert.equal(STEP, 6 * HOUR);
    for (let now = midnight - DAY; now < expiry; now += STEP) {
      if (now - STEP < change && change < now) f.records.edit(...f.edit(4, 0, 'OFF', change));
      if (now % DAY === 0) {
        const {eligible, cast, off} = f.records.closeDay(now);
        assert.deepEqual([eligible, cast, off], now < change ? [30, 4, 2] : [30, 5, 3]);
      }
      const result = gate.check(now, f.packet(0, now));
      assert.equal(result.allowed, true);
      assert.equal(result.state, now < confirmed ? 'issued' : 'off');
      assert.equal(result.event, now < confirmed ? 'renewed' : 'withheld');
      assert.equal(result.expires, now < confirmed ? now + DAY : expiry);
      if (now === confirmed) assert.equal(result.expires - now, 18 * HOUR);
    }

    // The last renewal was six hours before confirmation, leaving 18 hours.
    const covered = [], protectedJobs = [];
    let clock;
    const jobs = [expiry - 1, expiry].map(runMs => ({
      runMs,
      covered: () => covered.push(runMs),
      protected() { clock = runMs; protectedJobs.push(runMs); }
    }));
    const stop = dispatch(jobs, now => gate.check(now), () => clock).at(-1).result;
    assert.equal(stop.state, 'expired');
    assert.equal(stop.expires - change, delay);
    assert.deepEqual(covered, [expiry - 1]);
    assert.deepEqual(protectedJobs, [expiry - 1, expiry]);
    t.diagnostic(`Covered work stopped ${stop.expires - change} ms after the change.`);
  });
}
