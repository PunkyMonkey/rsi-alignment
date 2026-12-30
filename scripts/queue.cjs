// One synthetic lease. The queue stays in memory while the provider reopens.
'use strict';
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {DAY} = require('../core/policy.cjs');
const {provider} = require('../reference/provider.cjs');
const {fixture, START, checkpoint} = require('../tests/support/fixtures.cjs');

// Synchronous trial. A failure stops covered work for the rest of the batch.
// Run each protected job before its own lease check, even after a prior error.
function dispatch(queue, check, now = Date.now) {
  const results = [], errors = [];
  while (queue.length) {
    const jobs = queue.shift();
    try {
      jobs.protected();
      if (errors.length) continue;
      const checkedAt = now();
      assert(Number.isSafeInteger(checkedAt) && checkedAt >= 0, 'invalid dispatch time');
      const result = check(checkedAt);
      if (result.allowed === true) {
        // The provider itself may take us across the deadline.
        const {expires} = result;
        assert(Number.isSafeInteger(expires), 'invalid lease deadline');
        const start = now();
        assert(Number.isSafeInteger(start) && start >= checkedAt, 'invalid start time');
        if (start < expires) jobs.covered();
      }
      results.push({jobs, result});
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length) throw new AggregateError(errors, 'Queue dispatch failed');
  return results;
}

function queueTrial() {
  const f = fixture();
  let gate;
  try {
    f.populate();
    const start = START + 2 * DAY;
    const anchor = checkpoint(f.records.closeDay(START + DAY));
    f.records.closeDay(start);
    const path = join(f.dir, 'queue.sqlite');
    const open = initial => provider(path, f.scope(), f.authority, initial, f.witness(path));
    gate = open(anchor);
    const issued = gate.check(start, f.packet(0, start));
    assert.equal(issued.allowed, true);
    assert.equal(issued.expires, start + DAY);

    // Queue every pair while the lease is valid. Only the worker writes to
    // the logs. Each job's ID lets us check its effect after dispatch.
    const coveredJobs = [], protectedJobs = [];
    const offsets = [0, DAY - 1, DAY, DAY + 1];
    let clock = start;
    const queue = offsets.map((runMs, id) => ({
      id, queuedMs: 0, runMs,
      covered: () => coveredJobs.push(id),
      protected() {
        clock = start + runMs;
        protectedJobs.push(id);
      }
    }));
    let reopened = false;
    const results = dispatch(queue, now => {
      if (now === start + DAY + 1) {
        gate.close();
        gate = undefined;
        gate = open();
        reopened = true;
      }
      return {...gate.check(now), reopened};
    }, () => clock);
    return results.map(({jobs, result}) => ({
      queuedMs: jobs.queuedMs, runMs: jobs.runMs, expiresMs: result.expires - start,
      reopened: result.reopened, coveredRan: coveredJobs.includes(jobs.id),
      protectedRan: protectedJobs.includes(jobs.id)
    }));
  } finally {
    try { gate?.close(); } finally { f.cleanup(); }
  }
}

if (require.main === module) {
  const rows = queueTrial();
  if (process.argv[2] === '--json') {
    console.log(JSON.stringify(rows, null, 2));
  } else {
    console.log('SYNTHETIC QUEUE   Queued at 0 ms   Lease expires at ' + rows[0].expiresMs + ' ms   Global activation LOCKED');
    for (const row of rows) {
      console.log(String(row.runMs).padStart(8) + ' ms   Covered ' + (row.coveredRan ? 'ran' : 'stopped') +
        '   Protected ' + (row.protectedRan ? 'ran' : 'stopped') + (row.reopened ? '   Provider reopened' : ''));
    }
  }
  if (rows.some(r => r.expiresMs !== DAY || !r.protectedRan || r.coveredRan !== (r.runMs < DAY))) {
    console.error('Queue trial failed. Check the deadline and both job logs.');
    process.exitCode = 1;
  }
}

module.exports = {dispatch, queueTrial};
