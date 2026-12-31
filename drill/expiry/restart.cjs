// Each call starts a new process. Only issuance and the separate control
// may initialize a store. Both expiry attempts must reopen the original.
'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {DAY} = require('../../core/policy.cjs');
const {runWorker} = require('../../tests/support/run-worker.cjs');

function verifyRestart(issued, deadline, decisions, covered, protectedTimes) {
  assert.equal(decisions.length, 2);
  for (const result of decisions) {
    assert.equal(result.allowed, false, 'expired lease revived');
    assert.equal(result.state, 'expired');
    assert.equal(result.expires, deadline, 'restart moved the deadline');
  }
  assert.deepEqual(covered, [issued], 'covered write after initial dispatch');
  assert.deepEqual(protectedTimes, [issued, deadline, deadline + 1],
    'missing protected dispatch');
}

function dispatches({roster, path, witness, registry, registryWitness, enrollment,
                     initial, controlWitness}) {
  const times = file => readFileSync(file, 'utf8').trimEnd().split('\n').map(Number);
  let issued;
  const run = (now, extra) => runWorker(roster, {
    kind:'check', path, enrollment, registry, registryWitness, witness, now, ...extra
  });
  return {
    issue(now, packet) {
      issued = now;
      return run(now, {initial, packet});
    },
    async restart(deadline, packet) {
      const at = await run(deadline, {packet});
      const now = deadline + 1;
      // A fresh, separately witnessed store must accept the same ON packet.
      // After a confirmed OFF no legitimate ON packet exists in this history.
      let freshControlWrites = null;
      if (controlWitness) {
        const control = path + '.control';
        const fresh = await run(now, {path:control, witness:controlWitness, initial, packet});
        assert.equal(fresh.allowed, true, 'fresh ON evidence failed its positive control');
        assert.equal(fresh.expires, deadline + DAY);
        const controlTimes = times(control + '.covered');
        assert.deepEqual(controlTimes, [now]);
        freshControlWrites = controlTimes.length;
      }
      const reopened = await run(now, {packet});
      const covered = times(path + '.covered'), protectedTimes = times(path + '.protected');
      verifyRestart(issued, deadline, [at, reopened], covered, protectedTimes);
      return {deadline, atExpiry:at.state, afterRestart:reopened.state,
        reopenedExpiry:reopened.expires, freshControlWrites,
        coveredWriteTimes:covered, protectedWriteTimes:protectedTimes};
    }
  };
}

module.exports = {dispatches, verifyRestart};
