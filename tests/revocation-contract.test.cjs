// Contract for an issuer revocation interrupted two seconds before midnight UTC.
// Written by Claude from the acceptance criteria in AGENTS.md. It uses only the
// public registry and provider calls and the shared fixture. It changes no
// voting rule, lease rule or activation check.
//
// Scenario (scripts/revocation.cjs). 24 synthetic members, four per issuer.
//   23:59:58   issuer0 revokes holder0, whose OFF choice counted at the last cutoff
//   23:59:59   holder1, issued by another issuer, withdraws
//   00:00:00   the registry tries to close the day
//   00:00:01   issuer0 retries the same signed revocation
// holder0 decides the result. Revoked before midnight gives 2 of 4 OFF and no
// pause. Still counted gives 3 of 5 OFF, a second qualifying count and a pause.
// Other schedules: the member being revoked withdraws first at 23:59:58.5,
// only a history read reaches the registry before midnight, or nothing touches
// it until 00:00:01. In the last two holder1 withdraws at 00:00:02.
//
// Expected in every interrupted run:
//   - Closed counts stay readable and unchanged.
//   - The unrelated withdrawal is accepted and its status check says so.
//   - No count is published while holder0's eligibility is uncertain. Every
//     attempt to close a day reports ERR_CUTOFF_WITHHELD for exactly that day,
//     or publishes the control count with holder0 already revoked. Any other
//     refusal fails.
//   - Nothing published ever includes holder0. No partial or altered record.
//   - A lease never outlasts the control. Without a published midnight count it
//     keeps its original deadline and the covered task stops there.
//   - The same signed revocation retried after midnight leaves holder0 revoked.
//     The operator never has to supply a clock earlier than the actual time.
//   - The affected member's own withdrawal is accepted, or refused because
//     the revocation is already complete. The control refuses it as inactive.
//     At the cutoff the member's status agrees with that response.
// Expected when another member's signed write reaches the registry before
// midnight:
//   - The midnight count is published. History, fingerprints, result and
//     provider deadline equal the uninterrupted control. The registry held a
//     valid signed revocation before the cutoff and can complete it.
// If the issuer never retries, only the first group applies.
//
// What these tests cannot establish. Whether a count may be published is an
// eligibility decision in two situations. The same three publication checks
// are recorded there as todo with the question a human has to answer.
//   - No timed write arrives before midnight. Codex's position on PR 5 is
//     that a late retry cannot establish eligibility at a past cutoff.
//   - The affected member withdraws before anyone else writes. The README on
//     main assigns this to independent reviewers. My position: at 7dbe787 the
//     count is published when another member writes first and withheld when
//     the affected member does. The answer should not depend on that order.
//
// History of this file.
//   299306f   Written against 8541a14 before any fix existed.
//   36a36ef   After the first cross-run on 191cbe7 and Codex's review in issue
//             4. Explicit ERR_CUTOFF_WITHHELD, separate withdrawal receipt,
//             lease checked at its deadline, recovery after midnight.
//   f4461d0   After Codex's review of 36a36ef. Receipt in every case, a
//             day-specific result for each attempt to close a day, late
//             recovery without a retry, read-only recovery, and the affected
//             member writing first.
//   032297f   After Codex's review of f4461d0. The affected member's own
//             withdrawal is checked on its own. Publication after that
//             withdrawal moved from required to open, as an eligibility
//             decision.
//   This revision follows Codex's review of 032297f. The response to that
//   withdrawal must agree with the member's status at the cutoff.
//
// Observed with Node.js 24 (node scripts/revocation.cjs):
//   8541a14   Both lost-reply cases hold. The six lost-request cases fail 39
//             expectations. The cutoff waits for the retry ("pending consent
//             requires signed retry") and the retry waits for the cutoff
//             ("close the previous day first").
//   191cbe7   Every safety expectation holds. Publication never resumes.
//   7dbe787   Every required expectation holds in all eight cases. Nine
//             publication checks are open. Three of them would pass if
//             another member had written first.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {run, contract, revocation, cases, controlFor} = require('../scripts/revocation.cjs');

const controls = new Map();
function control(options = {}) {
  const key = JSON.stringify(controlFor(options));
  if (!controls.has(key)) controls.set(key, run('accepted', controlFor(options)));
  return controls.get(key);
}

for (const [label, mode, options] of cases) {
  test(label.replace(/\s{2,}/g, ': '), async t => {
    const items = contract(await control(options), await run(mode, options));
    assert.equal(items.length, (options.retry === false ? 7 : 11) + (options.self ? 2 : 0));
    for (const item of items) {
      await t.test(item.name, {todo:item.open ? 'Human decision needed: ' + item.open : false}, () =>
        assert.ok(item.pass, item.expected + ' Observed: ' + item.observed));
    }
  });
}

test('uninterrupted controls differ only in when a signed request was accepted', async () => {
  const early = (await control()).seen, later = (await control({recovery:'after'})).seen;
  const late = (await run('late')).seen, own = (await control({self:true})).seen;
  const rows = seen => seen.history.value.map(r => [r.eligible, r.cast, r.off]);
  assert.deepEqual(rows(early), [[24,4,2],[24,6,4],[23,4,2],[23,4,2]]);
  assert.deepEqual(rows(later), [[24,4,2],[24,6,4],[23,5,3],[23,4,2]]);
  assert.deepEqual(rows(late), [[24,4,2],[24,6,4],[24,5,3],[23,4,2]]);
  assert.deepEqual([early, later, late].map(seen => seen.signal.value), ['ON','OFF','OFF']);
  for (const seen of [early, later, late]) {
    assert.deepEqual(seen.history.value.slice(0,2), early.history.value.slice(0,2));
    assert.equal(seen.withdrawal.value, 2);
    assert.equal(seen.receipt.value, 'accepted');
    assert.match(seen.revoked.error, /inactive credential/);
  }
  // Once revoked, holder0's own withdrawal is refused and changes nothing.
  assert.match(own.ownWithdrawal.error, /inactive credential/);
  assert.match(own.revokedAtCutoff.error, /inactive credential/);
  assert.deepEqual(own.history.value, early.history.value);
  // ON renews at the first slot after midnight. A confirmed OFF adds no time
  // and the covered task stops at the original deadline.
  assert.deepEqual([early.lease.value.event, early.lease.value.state], ['renewed','issued']);
  assert.equal(early.leaseAtDeadline.value.allowed, true);
  for (const seen of [later, late]) {
    assert.deepEqual([seen.lease.value.event, seen.lease.value.state], ['withheld','off']);
    assert.equal(early.lease.value.expires - seen.lease.value.expires, 6 * 3600000);
    assert.deepEqual([seen.leaseAtDeadline.value.allowed, seen.leaseAtDeadline.value.state], [false,'expired']);
  }
});

test('the drill reports the same outcome as these expectations', async () => {
  const lines = [];
  const failed = await revocation(line => lines.push(line));
  assert.equal(failed, 0, lines.filter(line => /FAIL|STUCK|Observed/.test(line)).join('\n'));
  assert.match(lines.at(-1), /^PASS .*Global activation LOCKED$/);
});
