# Independent provider adapter

**This is an AI review. It does not count as the pending independent human review.** Global activation stays locked. The adapter authorizes one fixed local test task and nothing else. Synthetic data only. No rule, reference file or shared test helper is changed.

Checked on `main` at `9234c87` with Node.js 24.

## Why a second adapter exists

[INDUSTRY.md](../../../INDUSTRY.md#adapter-contract) invites providers to write their own adapter and to reuse the shipped contract test. [provider.cjs](provider.cjs) is such an adapter, written from that contract and [docs/VERIFICATION.md](../../../docs/VERIFICATION.md), with plain files in place of SQLite. It answers three questions:

1. Can the contract be implemented from the documents alone?
2. How much does the shipped contract test prove about an adapter?
3. Does a different storage design run into the same recovery problems as the reference?

The adapter is not independent in two parts. It reuses the signature format from `reference/proofs.cjs` and the witness client from `reference/witness.cjs`, as the contract asks. The witness is the separate store that accepts one new version of the state at a time.

## Result in four lines

- The adapter passes the shipped contract test and agrees with the reference provider on 2,520 steps of random lease histories (seeds 20270101, 1, 777 and 424242). Every lease state and event was reached.
- The contract cannot be implemented from the documents alone. Seven things had to be read out of the reference code. They are listed below.
- The shipped contract test notices 3 of 11 defects planted in the adapter. It never presents an OFF result.
- A request that was given up on and then delivered late stops the reference provider and the reference registry for good. The adapter is not affected. [repro-late-proposal.cjs](repro-late-proposal.cjs) shows it.

## What the written contract does not say

Each item had to be taken from `reference/provider.cjs` or `reference/proofs.cjs`.

| # | Missing from the contract | Where the answer was found | Sentence the contract could add |
|---|---|---|---|
| 1 | The purpose label of each signature | `authorize()` in the reference | "The council signs `trial-window`, the lab `release`, the provider `enrolled`, the evaluator `pass-no-hold`, the auditor `inspection-pass`." |
| 2 | The signed fields and their order | `leaseFields()` in the reference | "Each signs: provider, lab, release, capacity, revision, slot start, slot end, day, history tip, result." |
| 3 | The names of the evidence fields | `authorize()` in the reference | "Evidence carries `history`, `quorum`, `lab`, `provider`, `evaluator` and `auditor`. The contract's inspector is the `auditor` field." |
| 4 | What an OFF result needs | A comment in the reference | "OFF needs only the history and eight council signatures, so that a lab cannot suppress a pause by withholding its signature." |
| 5 | What evidence that does not verify does | A `catch` in the reference | "Evidence that fails verification counts as no evidence. The check is still recorded and the clock still advances." |
| 6 | Whether covered work is allowed after OFF | `advanceLease` in `core/policy.cjs` | "After OFF, covered work stays allowed until the lease already issued expires. OFF stops renewals. It does not stop work at once." |
| 7 | What to do when the witness holds a version that is neither the stored one nor the latest proposal | Nothing. The reference stops. | See the late proposal below. |

Item 6 matters to anyone reading "24-hour lease" as "stops within 24 hours". [INDUSTRY.md](../../../INDUSTRY.md#how-midnight-affects-the-pause) now gives 42 to 66 hours from the deciding choice.

## How much the shipped contract test proves

I planted eleven defects in the adapter, one at a time, each in a scratch copy. The middle column is the test that INDUSTRY.md tells providers to reuse. The right column is the step-by-step comparison with the reference in [tests/independent-adapter.test.cjs](../../../tests/independent-adapter.test.cjs).

| # | Defect planted in the adapter | Shipped contract test | Comparison with the reference |
|---|---|---|---|
| 1 | A confirmed OFF is not remembered, so a later ON would renew | passes | notices |
| 2 | A clock that runs backwards is accepted | passes | notices |
| 3 | A lease can be renewed at or after expiry | notices | notices |
| 4 | The evaluator's signature is not checked | notices | passes |
| 5 | The auditor's signature is not checked | passes | notices |
| 6 | The eight council signatures are not checked | notices | passes |
| 7 | The lab's signature is not checked | passes | passes |
| 8 | A history that ends before today is accepted | passes | passes |
| 9 | A history without the stored checkpoint is accepted | passes | notices |
| 10 | The 20% issuer cap is not checked | passes | passes |
| 11 | A pause lifts when a later day does not qualify | passes | passes |

The shipped test notices 3 of 11. The comparison notices 5 of 11. Four pass both: 7, 8, 10 and 11. The repository's own tests cover most of these for the reference provider. They do not run against a provider's adapter.

INDUSTRY.md already says that a passing contract test does not certify infrastructure. The table shows how far that goes: an adapter can pass while it forgets a pause.

## The late proposal

Every write prepares one proposal in a one-slot journal and asks the witness to accept it. If no reply comes, the next write prepares a new proposal in the same slot. If the first request then reaches the witness before the second, the witness holds a version whose contents are stored nowhere. Every later read and write is refused with "witness mismatch", also after a restart.

```sh
node review/claude/adapter/repro-late-proposal.cjs                    # exit 0 while all three cases stop
node review/claude/adapter/repro-late-proposal.cjs <tree>             # the same for another checkout
node review/claude/adapter/repro-late-proposal.cjs --contract <tree>  # exit 0 once none of them stops
```

The third form is a target for a fix. The step during which the late request arrives may be refused once. After it, nothing may be refused with a witness mismatch, and every step that works when the first request is lost for good must work and give the same result. On `main` no case meets this. On PR 5 the daily cutoff does.

| Case | `main` at `9234c87` | PR 5 at `7dbe787` |
|---|---|---|
| Provider check gets no reply, next check a second later | stops for good | stops for good |
| Daily cutoff gets no reply, cutoff again a second later | stops for good | **continues**, the first cutoff is completed |
| Issuer renewal gets no reply, renewal again a second later | stops for good | stops for good |

In each case the same steps succeed when the first request is lost for good. Holder edits are not affected on either revision: recovery keeps their journal entry until the witness has decided.

What it needs: a transport that can deliver a request after the sender gave up on it. The witness in the repository's tests is called in-process and answers at once, so this order cannot happen there. It is an ordinary event on a network with timeouts and retries. The script models it with a wrapper around the exchange function.

What it costs: nothing is counted wrongly and no lease is extended. The provider can no longer check, so covered work stops at expiry. The registry can no longer publish, accept a withdrawal or be read. There is no repair path in the code.

The adapter keeps up to 32 unconfirmed proposals and finishes whichever one the witness accepted. That is one possible design, not a recommendation for the reference.

## What the adapter does not cover

- Power loss between its file writes. It replaces files by rename and syncs them, and no test cuts power.
- Two machines sharing one state file. Its lock is a local file.
- More than 32 abandoned proposals in a row.
- Any real scheduler, network or key store.

## For the human reviewer

- Should the contract in INDUSTRY.md state items 1 to 6, so that a provider does not need to read the reference code?
- Should the shipped contract test present an OFF result, a clock that runs backwards and a missing lab or auditor signature?
- Who decides how a registry or provider recovers when the witness holds a version nobody stored? Today the answer is a permanent stop.
