# Extra contract checks for a provider adapter

**This is an AI review. It does not count as the pending independent human review.** Global activation stays locked. Synthetic data only. No voting rule, lease rule, reference file or shared test helper is changed.

[contract-extra.cjs](contract-extra.cjs) exports `providerContractExtra(label, openProvider)`. It uses the same adapter interface as the [shipped contract test](../../../tests/support/provider-contract.cjs) and adds 30 tests. [provider-contract-extra.test.cjs](../../../tests/provider-contract-extra.test.cjs) runs them against the reference provider. It also runs them against a second provider, written from the contract alone, whenever that file is present in `review/claude/adapter/provider.cjs`. The second provider is proposed in a separate pull request.

First run on 29 December 2026 with both providers. Run again on 30 December 2026 on `main` at `be1003e` with the reference provider alone and Node.js 24.24.0.

## Result

- The reference provider passes all 30 checks. So did the second provider, and the two did not disagree on any check.
- The shipped contract test notices 3 of the 11 planted defects. The extra checks notice all 11.
- Defect 1 is noticed only through the returned `state`. INDUSTRY.md asks for `state` but does not list its names. See [What the checks cannot notice](#what-the-checks-cannot-notice).

```sh
node --test tests/provider-contract-extra.test.cjs   # 30 tests with the reference alone, 60 with both providers
node scripts/verify.cjs                              # 167 tests, all pass
```

## How a check works

Every check opens a fresh adapter with its own state file and witness. The checks for one provider share one read-only history of six closed days. Each step asserts both `allowed` and `expires`.

The checks on defective evidence repeat four steps for each variant:

1. The defective evidence is the first evidence. Nothing is allowed and the expiry is 0, which means no lease was issued.
2. Correct evidence in the same slot issues the lease.
3. The defective evidence arrives in the next slot, on the next day. The original deadline stays, also after reopening.
4. Correct evidence in that same slot renews. So nothing but the defect caused the refusal.

In the history checks, the signatures match the defective history. An adapter that only checks signatures would accept it.

## What each check asserts and where it comes from

"I" is [INDUSTRY.md](../../../INDUSTRY.md#adapter-contract), "V" is [docs/VERIFICATION.md](../../../docs/VERIFICATION.md#trial-authorization). The names in the first column are shortened test names.

| Check | What must hold | Source |
|---|---|---|
| A confirmed OFF stops renewal and a later ON does not undo it | OFF adds no time. ON for the same slot, the next slot and a later slot after reopening adds none either. | I: "OFF stops renewals." "Reopening must preserve the deadline, accepted checkpoint and terminal states." |
| After OFF, covered work stays allowed only until the issued lease expires | Allowed 1 ms before expiry. Refused at expiry and later. | I: "At expiry the covered task must stop, including across restart." That work continues until then follows from "OFF stops renewals" and the example `confirmed OFF survives a later ON` in [vectors.json](../../../core/vectors.json). No sentence says it. |
| A first signal of OFF never issues a lease | Never allowed, expiry stays 0, also when ON follows. | V: "A new trial starts without permission." "OFF prevents new renewals even if a lab withholds its signature." |
| A pause confirmed earlier still gives OFF when a later day does not qualify | Signatures claiming ON do not issue a lease. The OFF result is accepted and final. | I: "A confirmed pause has no automated restart path in this prototype." |
| A paused history that everyone signs as ON does not renew | The adapter must compute the result itself. | V: "A provider recomputes the result from the aggregate history." |
| An OFF result with only seven council signatures changes nothing | The lease keeps its deadline and correct ON evidence still renews. | V: "Missing or invalid packets leave an existing deadline unchanged." |
| A clock that runs backwards (three checks) | During a lease, across a reopen, and before the first lease. The state is `fault`, nothing is allowed afterwards and the expiry does not move. | V: "Expiry and observed clock rollback are terminal for the trial." |
| Evidence without, or with a wrong, lab, provider, evaluator or auditor signature (eight checks) | No lease and no renewal. Wrong means: signed for the previous slot, signed for another purpose, signed by a council member, signed by another key under the right name, and for lab and provider also a trusted one that is not enrolled. | I: "ON also requires the lab, enrolled provider, evaluator and inspector. Bind approvals to a six-hour slot." |
| Fewer than eight council signatures, a member who signs twice, one wrong seat (three checks) | No lease and no renewal. | I: "Verify the signed history and eight distinct trial seats." |
| A history that ends before today | No lease and no renewal. | V: "The signed fields bind a specific provider, lab, release, capacity, revision, six-hour slot, day, aggregate history and ON or OFF result." That the day must be today was read from `decision()` in the reference. |
| A history without the stored checkpoint | Same, for a history with another first day and one that starts a day later. | V: "Tally checks require consecutive daily totals, a supplied checkpoint and at most 20% of eligible credentials per issuer." |
| A history with a missing day | Same, with the links recomputed and with the original links. | The same sentence. |
| A history with an altered earlier day | Same, for a count that does not match its fingerprint and a day that the next one does not link to. Not requested, added because no other check noticed these defects. | V: "Each daily fingerprint covers the compact JSON array [...]" with the previous fingerprint in it. |
| A history with one issuer above 20% | Same, for 21% today and 21% yesterday. A separate check asserts that exactly 20% renews. | The sentence on 20% above. |
| Renewal within the same six-hour slot does not move the deadline | Also after reopening. Evidence for the old slot does not renew in the next one. | I: "Duplicate or delayed delivery cannot push the deadline forward." V: "An accepted ON window ends 24 hours after its slot began." |
| Correct evidence at expiry, 1 ms later and one slot later does not renew (three checks) | Each with and without reopening first, then again one slot later. | I: "At expiry the covered task must stop, including across restart." V: "Expiry and observed clock rollback are terminal for the trial." |

## Eleven planted defects

Each defect was planted alone in the second provider, in a scratch copy of the tree, and all three columns were run there. The number in brackets is how many of the 30 extra checks failed. The unmodified copy passed all three.

| # | Defect planted in the adapter | Shipped contract test | Extra checks | Both together |
|---|---|---|---|---|
| 1 | A confirmed OFF is not remembered | passes | notices (4) | notices |
| 2 | A clock that runs backwards is accepted | passes | notices (3) | notices |
| 3 | A lease can be renewed at or after expiry | notices | notices (4) | notices |
| 4 | The evaluator's signature is not checked | notices | notices (1) | notices |
| 5 | The auditor's signature is not checked | passes | notices (1) | notices |
| 6 | The eight council signatures are not checked | notices | notices (5) | notices |
| 7 | The lab's signature is not checked | passes | notices (1) | notices |
| 8 | A history that ends before today is accepted | passes | notices (1) | notices |
| 9 | A history without the stored checkpoint is accepted | passes | notices (1) | notices |
| 10 | The 20% issuer cap is not checked | passes | notices (1) | notices |
| 11 | A pause lifts when a later day does not qualify | passes | notices (1) | notices |
| | **Noticed** | **3 of 11** | **11 of 11** | **11 of 11** |

Defects 4, 5 and 7 fail only the "wrong signature" check. A missing signature is still refused there, because the adapter also requires all evidence fields to be present. I therefore planted nine more defects. The extra checks noticed each one:

- the provider's signature is not checked;
- the lab, provider, evaluator or auditor signature is optional, but checked if present (four defects);
- a missing day is accepted;
- the links between days are not checked;
- the fingerprints are not checked;
- neither consecutive days nor links are checked.

## What the checks cannot notice

**Defect 1 is invisible in `allowed` and `expires` alone.** With the assertions on `state` switched off, all 30 checks pass on defect 1. The defective adapter forgets the OFF state, but it still stores the last fingerprint of the paused history as its checkpoint. Every later history must contain that checkpoint, so every later history is paused too, and a real ON history is refused. No lease time is gained through this interface.

If the adapter also fails to store that checkpoint, a later ON does renew. Three checks then fail on `allowed` and `expires`, without the state names. So the checks notice a forgotten pause that has consequences, and use `state` for one that has none yet.

**State names.** The checks use `new`, `issued`, `off`, `expired` and `fault` from [vectors.json](../../../core/vectors.json). INDUSTRY.md should list them if they are part of the contract.

**One expectation of mine was wrong.** After OFF without any lease, I expected the state to stay `off`. Both providers report `expired` from the next check on, because the expiry 0 has passed. Both states are final and allow nothing, so the checks accept either name there. They still require that nothing is allowed and that the expiry stays 0.

**A pause followed by a day that does not qualify can only be tested before the first lease.** During a lease it would take two more daily counts after the last renewal. The lease has expired by then.

Also outside these checks: power loss, two processes sharing one state, a failing witness (the shipped test covers part of this), revoked keys, and whether real covered work stops.

## How to merge this into the shared helper

Codex owns `tests/support/`. A possible order:

1. Return `evaluator` from `fixture()` in `tests/support/fixtures.cjs`. The fixture signs only histories that verify, so these checks add a second synthetic evaluator to the public roster to sign defective ones. With the key available, the `evaluator` and `authority` lines in `createWorld()` can go, and `f.evaluator` and `f.authority` take their place.
2. Move the constants, `relink`, `change`, `createWorld` and `providerContractExtra` into `tests/support/provider-contract.cjs`, and shorten the import paths.
3. Call `providerContractExtra(label, openProvider)` at the end of `providerContract`. Every adapter that already calls `providerContract` then runs all 31 tests, including the reference in `tests/provider.test.cjs`.
4. Delete `tests/provider-contract-extra.test.cjs`, or the checks run twice.

The shipped test should stay. It covers a witness that is offline and a lost reply, which the extra checks do not.

This merge was not tried. One call of `providerContractExtra` takes about four seconds on the machine used here.
