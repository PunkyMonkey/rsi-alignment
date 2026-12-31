// Single host, simulated UTC slots and actual elapsed time at the boundary.
'use strict';
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {DAY, STEP, HOUR} = require('../../core/policy.cjs');
const {fixture, START, checkpoint} = require('../../tests/support/fixtures.cjs');
const {provider} = require('../../reference/provider.cjs');
const {observe} = require('./observe.cjs');
const {dispatches} = require('./restart.cjs');

async function trial(pause) {
  const f = fixture();
  try {
    f.populate(8);
    const base = START + 2 * DAY;
    function count(now, off) {
      const row = f.records.closeDay(now);
      assert.deepEqual([row.eligible, row.cast, row.off], [100, 20, off]);
      return row;
    }
    const first = count(base - DAY, 8), second = count(base, 8);
    const path = join(f.dir, 'provider.sqlite');
    const jobs = dispatches({roster:f.roster, path, witness:f.witnessConfig(path),
      registry:f.file, registryWitness:f.witnessConfig(f.file), enrollment:f.scope(),
      initial:checkpoint(first), controlWitness:pause ? null : f.witnessConfig(path + '.control')});
    const issued = await jobs.issue(base, f.packet(0, base));
    assert.equal(issued.allowed, true);
    assert.equal(issued.expires, base + DAY);
    function check(now, packet) {
      const gate = provider(path, f.scope(), f.authority, undefined, f.witness(path));
      try { return gate.check(now, packet); } finally { gate.close(); }
    }

    // Two histories. Missing evidence lets the first lease lapse. In the
    // other history valid ON renewals continue until the second OFF count.
    let deadline = issued.expires;
    if (pause) {
      for (let i = 8; i < 12; i++)
        assert.equal(f.records.edit(...f.edit(i, 1, 'OFF', base + 1)), 2);
    }
    const renewals = [], withheld = [];
    for (let now = base + STEP; now < deadline; now += STEP) {
      if (pause && now % DAY === 0) count(now, 12);
      const result = check(now, pause ? f.packet(0, now) : undefined);
      assert.equal(result.allowed, true);
      const hour = (now - base) / HOUR;
      if (pause && hour < 48) {
        assert.equal(result.event, 'renewed');
        deadline = now + DAY;
        renewals.push(hour);
      } else {
        assert.equal(result.event, 'withheld');
        assert.equal(result.state, pause ? 'off' : 'issued');
        withheld.push(hour);
      }
      assert.equal(result.expires, deadline);
    }
    assert.deepEqual(renewals, pause ? [6,12,18,24,30,36,42] : []);
    assert.deepEqual(withheld, pause ? [48,54,60] : [6,12,18]);
    assert.equal(deadline, base + (pause ? 66 : 24) * HOUR);

    const effects = await observe(deadline, check, async () => {
      if (!pause) count(deadline, 8);
      return jobs.restart(deadline, f.packet(0, deadline));
    });
    // Use an unchanged ON voter's revision. Preserve all already closed days.
    const before = f.records.history();
    assert.deepEqual(before.slice(0, 2), [first, second]);
    assert.equal(f.records.edit(...f.edit(12, 1, 'WITHDRAW', deadline + 2)), 2);
    assert.equal(f.records.withdrawalStatus(...f.status(12, 1, deadline + 3)), 'accepted');
    const after = f.records.closeDay(base + (pause ? 3 : 2) * DAY);
    assert.deepEqual([after.eligible, after.cast, after.off], [100, 19, pause ? 12 : 8]);
    assert.deepEqual(f.records.history().slice(0, -1), before);
    return {initialChoices:second.cast, afterWithdrawal:after.cast, leaseMs:issued.expires-base,
      renewedAtHours:renewals, withheldAtHours:withheld, expiryHour:(deadline-base)/HOUR, ...effects};
  } finally { f.cleanup(); }
}

async function run() {
  return {missingRenewal:await trial(false), collectiveOff:await trial(true)};
}

if (require.main === module) run().then(result => {
  console.log(JSON.stringify(result, null, 2));
  console.log('PASS   Local workers, simulated leases, final 3 seconds elapsed per trial. Global activation LOCKED.');
}).catch(error => {
  console.error('NO PASS  ', error.message);
  process.exitCode = 1;
});
module.exports = {run};
