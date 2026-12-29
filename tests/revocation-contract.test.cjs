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
// A second schedule leaves the registry untouched until 00:00:01, so recovery
// starts after midnight and holder1 withdraws at 00:00:02.
//
// Expected in every interrupted run:
//   - Closed counts stay readable and unchanged.
//   - The unrelated withdrawal is accepted and its status check says so.
//   - No count is published while holder0's eligibility is uncertain. The first
//     cutoff attempt reports ERR_CUTOFF_WITHHELD for that day, or publishes the
//     control count with holder0 already revoked. Any other refusal fails.
//   - Nothing published ever includes holder0. No partial or altered record.
//   - A lease never outlasts the control. Without a published midnight count it
//     keeps its original deadline and the covered task stops there.
//   - The same signed revocation retried after midnight leaves holder0 revoked.
//     The operator never has to supply a clock earlier than the actual time.
// Expected when the registry is in use again before midnight:
//   - After the retry the midnight count is published. History, fingerprints,
//     result and provider deadline equal the uninterrupted control. The registry
//     held a valid signed revocation before the cutoff and can complete it.
// Open, recorded as todo, when recovery starts after midnight:
//   - The same three publication checks. Codex's position on PR 5 is that a
//     late retry cannot establish eligibility at a past cutoff. Humans need to
//     decide what resolves a disputed day and how the record continues.
// If the issuer never retries, only the first group applies.
//
// History of this file.
//   299306f   Written against 8541a14 before any fix existed.
//   This revision follows the first cross-run on 191cbe7 and Codex's review in
//   issue 4. A refusal now counts as withheld only with ERR_CUTOFF_WITHHELD.
//   The withdrawal receipt is separate from publication. The lease is checked
//   at its original deadline. Recovery after midnight is a new case.
//
// Observed with Node.js 24 (node scripts/revocation.cjs):
//   8541a14   Both lost-reply cases hold. The lost-request cases fail 9, 6 and 4
//             expectations. The cutoff waits for the retry ("pending consent
//             requires signed retry") and the retry waits for the cutoff
//             ("close the previous day first").
//   191cbe7   Every safety expectation holds. Three publication checks fail
//             when the registry was in use before midnight. Three are open.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {run, contract, revocation, cases} = require('../scripts/revocation.cjs');

const controls = {};
const control = recovery => (controls[recovery] ??= run('accepted', {recovery}));
const OPEN = 'Human decision needed: what resolves a disputed cutoff';

for (const [label, mode, options] of cases) {
  test(label.replace(/\s{2,}/g, ': '), async t => {
    const items = contract(await control(options.recovery ?? 'before'), await run(mode, options));
    assert.equal(items.length, options.retry === false ? 6 : 11);
    for (const item of items) {
      await t.test(item.name, {todo:item.open ? OPEN : false}, () =>
        assert.ok(item.pass, item.expected + ' Observed: ' + item.observed));
    }
  });
}

test('uninterrupted controls differ only in when a signed request was accepted', async () => {
  const early = (await control('before')).seen, later = (await control('after')).seen;
  const late = (await run('late')).seen;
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
