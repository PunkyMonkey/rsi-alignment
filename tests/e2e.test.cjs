'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {readdirSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {DAY, HOUR, STEP} = require('../core/policy.cjs');
const {open} = require('../protocol.cjs');

function protocolFolders() {
  return readdirSync(tmpdir()).filter(name =>
    name.startsWith('rsi-protocol-') || name.startsWith('rsi-protocol-witness-')).sort();
}

test('the end-to-end command runs the synthetic loop and exits cleanly', () => {
  const run = spawnSync(process.execPath, [join(__dirname, '..', 'e2e.cjs')],
    {encoding: 'utf8', timeout: 120000});
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Global activation LOCKED/);
  assert.match(run.stdout, /covered stopped   protected ran/);
  assert.match(run.stdout, /Withdrawal   one choice removed/);
  assert.match(run.stdout, /^PASS   choices, count, lease, stop, withdrawal$/m);
});

test('open removes its folders if setup throws', () => {
  const before = protocolFolders();
  assert.throws(() => open(-1));
  assert.deepEqual(protocolFolders(), before);
});

test('a second close does nothing', () => {
  const session = open();
  session.close();
  session.close();
});

test('protocol session supports ON renewal, collective OFF blocking, reopen and withdrawal status', () => {
  const session = open();
  try {
    const start = session.start;
    for (let i = 0; i < 20; i++) session.choose(i, i < 8 ? 'OFF' : 'ON', start);
    session.count(start + DAY);
    const base = start + 2 * DAY;
    session.count(base);

    const issued = session.beginLease(base);
    assert.equal(issued.allowed, true);
    assert.equal(issued.expires, base + DAY);

    // ON (8 of 20 OFF) extends the lease on renewal.
    const renewed = session.renew(base + STEP);
    assert.equal(renewed.allowed, true);
    assert.equal(renewed.state, 'issued');
    assert.equal(renewed.expires, base + STEP + DAY);

    // Four voters switch to OFF (12 of 20 OFF). First qualifying day still renews.
    for (let i = 8; i < 12; i++) session.choose(i, 'OFF', base + STEP + 1);
    session.count(base + DAY);
    assert.equal(session.renew(base + DAY).expires, base + 2 * DAY);
    const deadline = base + 66 * HOUR;
    assert.equal(session.renew(base + DAY + 3 * STEP).expires, deadline);

    // Second consecutive qualifying day blocks renewal and keeps the 66h deadline.
    session.count(base + 2 * DAY);
    const blocked = session.renew(base + 2 * DAY);
    assert.equal(blocked.allowed, true);
    assert.equal(blocked.state, 'off');
    assert.equal(blocked.expires, deadline);

    // Covered work stops at expiry while protected work continues across reopen.
    const atExpiry = session.renew(deadline);
    assert.equal(atExpiry.allowed, false);
    assert.equal(atExpiry.state, 'expired');
    assert.equal(atExpiry.expires, deadline);
    assert.equal(atExpiry.covered, false);
    assert.equal(atExpiry.protected, true);

    session.reopen();
    const afterReopen = session.renew(deadline + 1);
    assert.equal(afterReopen.allowed, false);
    assert.equal(afterReopen.state, 'expired');
    assert.equal(afterReopen.expires, deadline);
    assert.equal(afterReopen.covered, false);
    assert.equal(afterReopen.protected, true);

    const work = session.recorded();
    assert(work.covered.every(t => t < deadline));
    assert(work.protected.includes(deadline) && work.protected.includes(deadline + 1));

    // Holder withdrawal and status verification after expiry.
    assert.equal(session.choose(12, 'WITHDRAW', deadline + 2), 2);
    assert.equal(session.withdrawalStatus(12, 1, deadline + 3), 'accepted');
    const after = session.count(base + 3 * DAY);
    assert.deepEqual([after.eligible, after.cast, after.off], [100, 19, 12]);
  } finally {
    session.close();
  }
});

test('protocol session refuses invalid calls, missing-day renewal, backward clock and post-close use', () => {
  const session = open();
  const start = session.start;
  const base = start + 2 * DAY;
  try {
    for (let i = 0; i < 20; i++) session.choose(i, i < 8 ? 'OFF' : 'ON', start);
    session.count(start + DAY);
    session.count(base);

    // Before a lease starts.
    assert.throws(() => session.renew(base), /lease not started/);
    assert.throws(() => session.reopen(), /lease not started/);

    // withdrawalStatus validation and before any withdrawal.
    assert.throws(() => session.withdrawalStatus(999, 0, base), /unknown person/);
    assert.throws(() => session.withdrawalStatus(12, -1, base), /field/);
    assert.equal(session.withdrawalStatus(12, 99, base), 'unknown');
    assert.equal(session.withdrawalStatus(12, 1, base), 'unknown');

    // Missing-day renew matches check() by failing safe without adding lease time.
    const issued = session.beginLease(base);
    assert.equal(issued.expires, base + DAY);
    const extended = session.renew(base + STEP);
    assert.equal(extended.expires, base + STEP + DAY);
    const missingDay = session.renew(base + DAY + 1);
    assert.equal(missingDay.allowed, true);
    assert.equal(missingDay.state, 'issued');
    assert.equal(missingDay.expires, base + STEP + DAY);

    // Backward clock latches a fault that persists across reopen.
    const faulted = session.renew(base + DAY);
    assert.equal(faulted.allowed, false);
    assert.equal(faulted.state, 'fault');
    assert.equal(faulted.covered, false);
    assert.equal(faulted.protected, true);

    session.reopen();
    const afterFaultReopen = session.renew(base + DAY + STEP);
    assert.equal(afterFaultReopen.allowed, false);
    assert.equal(afterFaultReopen.state, 'fault');
    assert.equal(afterFaultReopen.covered, false);
    assert.equal(afterFaultReopen.protected, true);
  } finally {
    session.close();
  }

  // All three methods refuse after close().
  assert.throws(() => session.renew(base + DAY + STEP), /session closed/);
  assert.throws(() => session.reopen(), /session closed/);
  assert.throws(() => session.withdrawalStatus(12, 1, base + DAY + STEP), /session closed/);
});
