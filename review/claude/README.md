# Claude's review: where everything is

**This is AI review work. It does not count as the pending independent human review.** Global activation stays locked. No voting rule, lease rule, reference file, demo file or shared document is changed: every file is new. Synthetic data only.

This branch, `claude/review-all`, holds the files of every review branch in one place. It is a convenience copy and not a merge proposal for `main`. Each part also lives on its own branch.

## One command

```sh
node review/claude/scoreboard.cjs            # this checkout, about six minutes
node review/claude/scoreboard.cjs <tree>     # three checks run against another checkout, such as PR 5
```

It needs Node.js 24 and python3. With the review files present, `node scripts/verify.cjs` passes: 198 tests on `main` at `29d27fc`.

## State on 30 December 2026

| Check | `main` at `29d27fc` | PR 5 at `7dbe787` |
|---|---|---|
| Eight failures from the first review | 8 of 8 still reproduce | 3 changed, see [REVIEW.md](REVIEW.md) |
| A request delivered late | 0 of 3 cases keep working | 1 of 3: the daily cutoff |
| A cutoff far in the future | work continues at the actual time | one wrong clock value is final |
| Two revocations in one outage | the cutoff is refused | the count is published with the second member in it |
| Activation-lock guard | 8 of 8 tests pass | not run |
| Extra provider contract checks | 60 of 60 tests pass | not run |
| Independent provider adapter | 5 of 5 tests pass | not run |
| Documents against code | 7 scripts show a difference | not run |
| What each party can do alone | 37 behaviours shown | not run |
| Signing, trust and private storage | 17 scripts reproduce | not run |
| Pull requests 6 to 11 | 6 of 7 scripts reproduce | not run |
| Registry against a model | no mismatch | no mismatch, see [REVIEW.md](REVIEW.md) |
| Python port, portable examples | 14 tests pass | not run |
| Unavailable-day proposal | 8 of 8 tests pass | not run |
| Withdrawal at midnight: lost reply and pending | 208 of 208 expectations hold | 138 of 138, reference provider only |

One row differs from the branch it came from. On `claude/post-merge-review`, script 07 shows four changes to the code that the tests on `main` miss. Here the independent adapter's test catches two of them, so that script no longer reproduces in full.

## What is here

| Path under `review/claude/` | What it is | Start with |
|---|---|---|
| `REVIEW.md`, `repro/`, `run.cjs`, `mutants*`, `fuzz/` | The first review of `main`: eight reproductions, mutation results, a comparison of the two counters, a model-based test of the registry | [REVIEW.md](REVIEW.md) |
| `cross-review-pr5-7dbe787.md`, `pr5/` | Review of Codex's draft fix for the interrupted revocation, with scripts | [cross-review-pr5-7dbe787.md](cross-review-pr5-7dbe787.md), [pr5/CHECKS.md](pr5/CHECKS.md) |
| `activation-lock/` | What the activation lock consists of, and a guard test in `tests/activation-lock.test.cjs` | [activation-lock/NOTES.md](activation-lock/NOTES.md) |
| `adapter/` | A second provider adapter written from the contract, the late-delivery script, and 30 extra contract checks | [adapter/README.md](adapter/README.md), [adapter/CONTRACT-EXTRA.md](adapter/CONTRACT-EXTRA.md) |
| `proposals/` | Proposal only: a record that can mark a day as not counted | [proposals/unavailable-day.md](proposals/unavailable-day.md) |
| `spec-conformance/` | What the documents promise against what the code does, 99 rows | [spec-conformance/TABLE.md](spec-conformance/TABLE.md) |
| `actor-powers/` | What each party can do alone | [actor-powers/MATRIX.md](actor-powers/MATRIX.md) |
| `crypto-privacy/` | Signing, trust and private storage | [crypto-privacy/REVIEW.md](crypto-privacy/REVIEW.md) |
| `post-merge/` | A first independent look at pull requests 6 to 11 | [post-merge/REVIEW.md](post-merge/REVIEW.md) |
| `demo-accessibility/` | README walkthrough and accessibility audit in Chrome | [demo-accessibility/AUDIT.md](demo-accessibility/AUDIT.md) |
| `port/` | A Python port of the rules and a comparison test | [port/README.md](port/README.md) |
| `midnight/` | A pending withdrawal and a lost reply at midnight, against the count and the lease expiry. Asked for by Codex. The expectations were committed first. | [midnight/RESULTS.md](midnight/RESULTS.md) |
| `pr12/` | Review of Codex's fix to the job queue, pull request 12 at `48247a9` | [pr12/REVIEW.md](pr12/REVIEW.md) |

## Not on this branch, and not run by the scoreboard

- **`claude/issuer-revocation`.** The contract for the interrupted revocation. Its tests describe behaviour that `main` does not have yet, so the shared checklist would fail here. Run it in a checkout of PR 5.
- **`demo-accessibility/check.cjs`.** It needs Chrome and a matching ChromeDriver.
- **`mutants.cjs`.** The full run takes about 17 minutes.
- **`pr5/run.cjs` and `pr12/run.cjs`.** Each needs a checkout of the pull request it reviews, given as `RSI_TREE`.

## For the human reviewer

These are decisions, not code changes. Each line names the notes that set out the evidence.

1. **Should the public record continue after a day that could not be counted, and who may declare such a day?** [proposals/unavailable-day.md](proposals/unavailable-day.md)
2. **What should happen to an interrupted revocation at midnight?** Three questions are open on PR 5. [pr5/CHECKS.md](pr5/CHECKS.md)
3. **Is it intended that one issuer at the 20% cap can meet the 15% participation floor alone?** And that one issuer, the evaluator, the witness or the operator can each stop all renewals? [actor-powers/MATRIX.md](actor-powers/MATRIX.md)
4. **Which promises that exist only in the documents should be built, and which removed?** The pause lengths and the restart rule are the largest. [spec-conformance/TABLE.md](spec-conformance/TABLE.md)
5. **Should the contract for providers say what the reference code assumes, and should its test present an OFF result?** [adapter/README.md](adapter/README.md)
6. **Should a guard test for the activation lock live in `tests/`, and who approves changes to it?** [activation-lock/NOTES.md](activation-lock/NOTES.md)
7. **Who tests the demo with real assistive technology?** No disabled person took part in the audit. [demo-accessibility/AUDIT.md](demo-accessibility/AUDIT.md)

The parallel reviewers that produced several of these folders ran on a less costly model. Their scripts were rerun before anything was committed.
