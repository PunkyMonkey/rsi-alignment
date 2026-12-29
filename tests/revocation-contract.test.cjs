// Contract for an issuer revocation interrupted two seconds before midnight UTC.
// Written by Claude against 8541a14, before any fix existed, from the acceptance
// criteria in AGENTS.md. It uses only the public registry and provider calls and
// the shared fixture. It changes no voting rule, lease rule or activation check.
//
// Scenario (scripts/revocation.cjs). 24 synthetic members, four per issuer.
//   23:59:58   issuer0 revokes holder0, whose OFF choice counted at the last cutoff
//   23:59:59   holder1, issued by another issuer, withdraws
//   00:00:00   the registry tries to close the day
//   00:00:01   issuer0 retries the same signed revocation
// holder0 decides the result. Revoked before midnight gives 2 of 4 OFF and no
// pause. Still counted gives 3 of 5 OFF, a second qualifying count and a pause.
//
// Expected outcomes, decided before reading any implementation of a fix:
//   1. Closed counts stay readable and unchanged while the revocation is unresolved.
//   2. holder1's withdrawal is accepted. One member's uncertain eligibility
//      cannot keep another member's choice in the count.
//   3. No count is published while holder0's eligibility is uncertain. The
//      registry either withholds the midnight count or first completes the
//      revocation itself. A count that still includes holder0 would count a
//      choice a trusted issuer has signed away. A count that drops holder0
//      without a recorded revocation would guess.
//   4. The same signed revocation retried at 00:00:01 leaves holder0 revoked.
//      The operator never has to supply a clock earlier than the actual time.
//   5. The day then closes. History, fingerprints, collective result and the
//      provider deadline equal the uninterrupted run that accepted the
//      revocation before midnight. A withheld count never adds lease time.
//   6. If the issuer never retries, expectations 1 to 3 still hold. Resuming
//      after more than one missed cutoff is outside this contract. It needs a
//      human decision, because the daily record has no way to mark a day as
//      withheld.
//
// Observed on 8541a14 (node scripts/revocation.cjs):
//   Reply lost after acceptance   all nine expectations hold.
//   Request lost before acceptance   seven fail. History and the unrelated
//     withdrawal are refused with "pending consent requires signed retry". The
//     cutoff is refused with the same message and the retry at 00:00:01 with
//     "close the previous day first". Neither can go first at the actual time.
//   No retry   two fail, for the same first reason.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {run, contract, revocation} = require('../scripts/revocation.cjs');

let controls;
const accepted = () => (controls ??= run('accepted'));

async function expectations(t, mode, retry) {
  const items = contract(await accepted(), await run(mode, retry));
  assert.equal(items.length, retry ? 9 : 4);
  for (const item of items) {
    await t.test(item.name, () => assert.ok(item.pass, item.expected + ' Observed: ' +
      (typeof item.observed === 'string' ? item.observed : JSON.stringify(item.observed))));
  }
}

test('uninterrupted controls differ only in when the revocation was accepted', async () => {
  const before = (await accepted()).seen, after = (await run('late')).seen;
  const [a, b] = [before.history.value, after.history.value];
  assert.equal(a.length, 4);
  assert.deepEqual(a.slice(0,2), b.slice(0,2));
  assert.deepEqual(a.map(r => [r.eligible, r.cast, r.off]), [[24,4,2],[24,6,4],[23,4,2],[23,4,2]]);
  assert.deepEqual(b.map(r => [r.eligible, r.cast, r.off]), [[24,4,2],[24,6,4],[24,5,3],[23,4,2]]);
  assert.deepEqual([before.signal.value, after.signal.value], ['ON','OFF']);
  // Both controls accept the unrelated withdrawal and end with holder0 revoked.
  for (const seen of [before, after]) {
    assert.equal(seen.withdrawal.value, 2);
    assert.equal(seen.withdrawalStatus.value, 'accepted');
    assert.match(seen.revoked.error, /inactive credential/);
  }
  // ON renews at the first slot after midnight. A confirmed OFF adds no time.
  assert.deepEqual([before.lease.value.event, before.lease.value.state], ['renewed','issued']);
  assert.deepEqual([after.lease.value.event, after.lease.value.state], ['withheld','off']);
  assert.equal(before.lease.value.expires - after.lease.value.expires, 6 * 3600000);
});

test('a reply lost after witness acceptance matches the accepted control', async t => {
  await expectations(t, 'reply-lost', true);
});

test('a request lost before witness acceptance, retried at 00:00:01, matches the accepted control', async t => {
  await expectations(t, 'request-lost', true);
});

test('a revocation that is never retried withholds the count and blocks nobody else', async t => {
  await expectations(t, 'request-lost', false);
});

test('the drill reports the same outcome as these expectations', async () => {
  const lines = [];
  const failed = await revocation(line => lines.push(line));
  assert.equal(failed, 0, lines.filter(line => /FAIL|STUCK|Observed/.test(line)).join('\n'));
  assert.match(lines.at(-1), /^PASS .*Global activation LOCKED$/);
});
