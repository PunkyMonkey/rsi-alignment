# Independent provider adapter

**This is an AI review. It does not count as the pending independent human review.** Global activation stays locked. The adapter authorizes one fixed local test task and nothing else. Synthetic data only. No rule, reference file or shared test helper is changed.

First checked on `main` at `9234c87`. Checked again on 30 December 2026 on `main` at `be1003e` with Node.js 24.

## Why a second adapter exists

[INDUSTRY.md](../../../INDUSTRY.md#adapter-contract) invites providers to write their own adapter and to reuse the shipped contract test. [provider.cjs](provider.cjs) is such an adapter, written from that contract and [docs/VERIFICATION.md](../../../docs/VERIFICATION.md), with plain files in place of SQLite. It answers three questions:

1. Can the contract be implemented from the documents alone?
2. How much does the shipped contract test prove about an adapter?
3. Does a different storage design run into the same recovery problems as the reference?

The adapter is not independent in two parts. It reuses the signature format from `reference/proofs.cjs` and the witness client from `reference/witness.cjs`, as the contract asks. The witness is the separate store that accepts one new version of the state at a time.

## Result in three lines

- The adapter passes the shipped contract test and agrees with the reference provider on 2,520 steps of random lease histories (seeds 20270101, 1, 777 and 424242). Every lease state and event was reached.
- The contract cannot be implemented from the documents alone. Four things had to be read out of the reference code, and two more are stated only in part. They are listed below.
- The shipped contract test notices 3 of 11 defects planted in the adapter. It never presents an OFF result.

## What the written contract does not say

Items 1, 2, 3 and 5 had to be taken from `reference/provider.cjs` or `reference/proofs.cjs`. Items 4 and 6 are stated in part, as the last column says.

| # | Missing from the contract | Where the answer was found | Sentence the contract could add |
|---|---|---|---|
| 1 | The purpose label of each signature | `authorize()` in the reference | "The council signs `trial-window`, the lab `release`, the provider `enrolled`, the evaluator `pass-no-hold`, the auditor `inspection-pass`." |
| 2 | The signed fields and their order | `leaseFields()` in the reference | "Each signs: provider, lab, release, capacity, revision, slot start, slot end, day, history tip, result." |
| 3 | The names of the evidence fields | `authorize()` in the reference | "Evidence carries `history`, `quorum`, `lab`, `provider`, `evaluator` and `auditor`. The contract's inspector is the `auditor` field." |
| 4 | What an OFF result needs. **Partly stated:** the contract says ON "also requires the lab, enrolled provider, evaluator and inspector", and `docs/VERIFICATION.md` says OFF stops renewals even if a lab withholds its signature. No sentence says what OFF itself needs. | A comment in the reference | "OFF needs only the history and eight council signatures, so that a lab cannot suppress a pause by withholding its signature." |
| 5 | What evidence that does not verify does | A `catch` in the reference | "Evidence that fails verification counts as no evidence. The check is still recorded and the clock still advances." |
| 6 | Whether covered work is allowed after OFF. **Partly stated:** `core/vectors.json` has the case "confirmed OFF survives a later ON", which shows it. The contract text does not say it. | `advanceLease` in `core/policy.cjs` | "After OFF, covered work stays allowed until the lease already issued expires. OFF stops renewals. It does not stop work at once." |

Item 6 matters to anyone reading "24-hour lease" as "stops within 24 hours". [INDUSTRY.md](../../../INDUSTRY.md#how-midnight-affects-the-pause) now gives 42 to 66 hours from the deciding choice.

## How much the shipped contract test proves

I planted eleven defects in the adapter, one at a time, each in a scratch copy. The second column is the test that INDUSTRY.md tells providers to reuse. The last two columns are the step-by-step comparison with the reference in [tests/independent-adapter.test.cjs](../../../tests/independent-adapter.test.cjs), from seed 20270101. The comparison is random, so what it notices depends on how long it runs: once with the default of 12 sequences, as the shared checklist runs it, and once with 24 (`RSI_ADAPTER_SEQUENCES=24`). Run again on `main` at `b806767`.

| # | Defect planted in the adapter | Shipped contract test | Comparison, 12 sequences (default) | Comparison, 24 sequences |
|---|---|---|---|---|
| 1 | A confirmed OFF is not recorded as a pause: the lease is still reported as `issued`. Permission and expiry stay the same, because the stored checkpoint still stops every renewal | passes | notices | notices |
| 2 | A clock that runs backwards is accepted | passes | notices | notices |
| 3 | A lease can be renewed at or after expiry | notices | notices | notices |
| 4 | The evaluator's signature is not checked | notices | passes | passes |
| 5 | The auditor's signature is not checked | passes | passes | notices |
| 6 | The eight council signatures are not checked | notices | passes | passes |
| 7 | The lab's signature is not checked | passes | passes | passes |
| 8 | A history that ends before today is accepted | passes | passes | passes |
| 9 | A history without the stored checkpoint is accepted | passes | notices | notices |
| 10 | The 20% issuer cap is not checked | passes | passes | passes |
| 11 | A pause lifts when a later day does not qualify | passes | passes | passes |

The shipped test notices 3 of 11. The comparison notices 4 of 11 on its default run and 5 of 11 with twice as many sequences: defect 5 needs the longer run. Four pass all three: 7, 8, 10 and 11. The repository's own tests cover most of these for the reference provider. They do not run against a provider's adapter. The [30 extra checks](CONTRACT-EXTRA.md) notice all 11.

INDUSTRY.md already says that a passing contract test does not certify infrastructure. The table shows how far that goes: an adapter can pass while it reports a paused lease as issued (defect 1), or while it accepts a clock that runs backwards (defect 2).

## How the adapter stores its state

Two plain files: the state, and the proposals that the witness has not confirmed yet. It keeps up to 32 unconfirmed proposals and finishes whichever one the witness accepted. That is one possible design, not a recommendation for the reference. If an empty lock file remains (the error names the path), confirm no process is using the state, then delete that file. A stopped takeover lock is not removed automatically. The error names that file. Confirm no process is using the state, then delete that takeover file by hand.

## What the adapter does not cover

- Power loss between its file writes. It replaces files by rename and syncs them, and no test cuts power.
- Two machines sharing one state file. Its lock is a local file.
- More than 32 abandoned proposals in a row.
- Any real scheduler, network or key store.

## For the human reviewer

- Should the contract in INDUSTRY.md state items 1, 2, 3 and 5, and say items 4 and 6 in one sentence each, so that a provider does not need to read the reference code?
- Should the shipped contract test present an OFF result, a clock that runs backwards and a missing lab or auditor signature?
