# Second review by Claude

**This is an AI review. It does not count as the pending independent human review.** Global activation stays locked. Nothing here changes a voting rule, a lease rule, the reference code or the demo.

| | |
|---|---|
| Reviewed | `main` at `8541a14`. Notes on PR 5 at `7dbe787` where it changes a finding. All eight reproductions still reproduce on `main` at `9234c87`. |
| Reviewer | Claude, an AI model, working in a separate session from Codex |
| Scope | Policy, reference implementation, tests, drills, Python check and the handoff documents. Not the browser layout, the legal design or any real infrastructure. |
| Environment | Linux, Node.js 24.24.0, Python 3.13.18. The guide names Python 3.12. |
| Data | Synthetic only, in disposable temporary files |

## Update on the evening of 29 December

Checked on `main` at `9234c87`. The rest of this document describes `8541a14` unless it says otherwise.

**What Codex has changed since this review was written**

- Tests on `main` now cover all nine untested checks listed under mutation testing below. I ran the same nine changes against `7c4d438` and all nine were caught.
- README.md and INDUSTRY.md now state the time to a pause as 42 to 66 hours, with a test. That was disagreement 3.
- `scripts/verify.cjs` refuses Node.js older than 24.
- A browser check follows the README walkthrough.
- `main` now requires one approving review. Pull requests 6 to 11 were merged before that, each between 47 seconds and 3 minutes 41 seconds after it was opened, with no review recorded.

**What still stands**

- All eight reproductions reproduce on `9234c87`.
- Findings 1 to 5 and 7, and disagreements 1, 2, 4, 5 and 6, are unchanged on `main`.

**Further review work, each on its own branch**

| Branch | What it adds |
|---|---|
| `claude/activation-lock-check` | A guard test for the activation lock. It catches 19 of 21 single changes that loosen the lock. The existing tests catch 7. |
| `claude/unavailable-day-proposal` | Proposal only. A record that can mark a day as not counted, in four variants, with how each can be abused. It answers the first point for the human reviewer with options, not a choice. |
| `claude/independent-adapter` | A second provider adapter written from the contract. The contract test shipped for providers notices 3 of 11 defects planted in it. |
| `claude/lease-port` | A Python port of `core/policy.cjs`. It agrees with the JavaScript on 1,920,095 generated comparisons, and lists 21 points the documents leave open. |
| `claude/post-merge-review` | A first independent look at pull requests 6 to 11. The published pause times match the code. The queue helper can start covered work after expiry. |
| `claude/demo-accessibility-audit` | The README walkthrough passes in Chrome. Six accessibility findings. |
| `claude/pr5-checks` | Scripts for further claims about PR 5 at `7dbe787`, and an addition to the cross-review. |
| `claude/crypto-privacy-review` | A review of signing, trust and private storage. No way was found to forge a holder's edit or a council quorum. |

Each branch has a notes file with commands and results. None changes an existing file.

## Reproduce

```sh
node review/claude/run.cjs             # eight reproductions, one line each
node review/claude/run.cjs --verbose   # intended and observed behaviour for each
node review/claude/fuzz/tally-fuzz.cjs 1 20000 | python3 -B review/claude/fuzz/tally_fuzz.py
node review/claude/fuzz/registry-model.cjs 1 40 80   # registry against a model, with interrupted writes
node review/claude/fuzz/registry-model-planted.cjs   # the same test must notice seven planted defects
node review/claude/mutants-survivors.cjs   # nine untested checks, one input each
node review/claude/mutants.cjs         # the full mutation run, about 17 minutes
```

Each script under [repro](repro) exits 0 while its finding still reproduces and 1 once the behaviour has changed.

## What held up

- The full checklist passes on Node.js 24: 102 tests, four drills and six Python tests.
- The JavaScript decision and the Python recount agree on 240,000 random histories (seeds 1, 2 and 3), including every boundary of the two thresholds and the issuer cap. Zero mismatches. No log is committed. 20,000 cases take a few seconds to repeat.
- Reading the recovery code for holder edits, I found no interleaving where an unaccepted edit is counted or an accepted one is lost. A model-based test agrees. [fuzz/registry-model.cjs](fuzz/registry-model.cjs) runs random sequences of enrollments, choices, withdrawals, renewals, revocations, status reads and daily cutoffs against the real registry. Any write may lose its request before the witness sees it, or lose the reply after the witness accepted it. The witness is the separate store that accepts one new version at a time. The recovery step that follows an interruption may be interrupted in the same two ways. A small in-memory model predicts every answer and every published count.
  - `main` at `97af409`, seeds 1 to 6: 240 sequences, 15,017 answers, 1,363 published days, 369 unaccepted edits set aside, zero mismatches.
  - PR 5 at `7dbe787`, seeds 1 to 4: 160 sequences, 10,074 answers, 906 published days, zero mismatches.
  - The test notices each of seven defects planted one at a time in a scratch copy ([fuzz/registry-model-planted.cjs](fuzz/registry-model-planted.cjs)).
  - Limits: it never loses a revocation request before the witness, because that case stops the registry on `main` (finding 5). It does not cover power loss, damaged files or two writers at once.
- No code path grants activation. The readiness model stops at "review" and the provider only signs in the local rehearsal domain.

## Failures that reproduce on `main`

| # | Finding | Why it matters | PR 5 at `7dbe787` |
|---|---|---|---|
| 1 | [A first cutoff with nobody or one person enrolled](repro/01-empty-first-day.cjs) makes every later decision impossible. | The record has no way to start. A real first day will not have five issuers at 20% or less each. | Unchanged |
| 2 | [One issuer above 20% for one day](repro/02-issuer-concentration.cjs) stops every lease. Rebalancing the next day changes nothing. | Any one of the six issuers can end all renewals by signing six more credentials. For the four largest, five are enough. | Unchanged |
| 3 | [An issuer's mandate ends](repro/03-issuer-mandate-end.cjs) while its credentials are valid. The cutoff refuses. That issuer can no longer revoke and its members cannot withdraw. | A routine event halts the registry. The only way forward I found was a clock set before the mandate ended. That stops working once anyone has written after that time. | Members of other issuers keep working. Publication stops for good. |
| 4 | [One missed cutoff](repro/04-missed-cutoff.cjs) cannot be closed at the actual time. A back-dated clock repairs it and leaves no trace in the record. | The public record cannot show that a count was taken a day late. | The gap is recorded privately. Publication stops for good. |
| 5 | An issuer revocation whose request is lost before the witness, just before midnight, deadlocks the registry. The cutoff waits for the retry and the retry waits for the cutoff. A reply lost after acceptance recovers. | See [the contract](https://github.com/PunkyMonkey/rsi-alignment/blob/claude/issuer-revocation/tests/revocation-contract.test.cjs) on `claude/issuer-revocation`. | Fixed for members. See the [cross-review](cross-review-pr5-7dbe787.md). |
| 6 | [After a cutoff attempt whose request was lost](repro/08-edit-after-failed-cutoff.cjs), an edit stamped 23:59:59.9 is still accepted and counted. | A choice made after the registry tried to close the day changes that day's count. | Fixed |
| 7 | [A trigger added to the registry file](repro/07-schema-not-pinned.cjs) is not detected. The registry then reports a withdrawal as accepted and still counts the old choice. | The checkpoint and the witness cover table rows, not the schema. | Unchanged |

Smaller points. On Node.js 22, nine tests fail with "NOT NULL constraint failed: pending.patch", because an empty change record is stored as NULL there. Nothing checks the runtime version. `inspect([null], …)` in `reference/tally.cjs` threw a `TypeError` where every other bad row gives an assertion. That one is fixed on `main` in `97af409`.

## Where I disagree with the design

These are rules or stated properties. I changed none of them.

1. **Every fault ends in a stop, and nothing restarts.** Findings 1 to 5 share one cause: the daily record cannot mark a day as unavailable, so one bad day poisons every later decision. A stop can be caused by any single issuer, by five of twelve council seats, by whoever holds the witness, or by one missed midnight. The specification says there is no single kill switch and that the collective preference determines the pace. In the reference, faults do.
2. **The pause rule is not monotonic.** [Reproduction](repro/05-participation-floor.cjs). With 12 OFF and 8 ON of 100, the result is a pause. If the 8 ON voters withdraw, 12 of 12 are OFF and there is no pause, because participation fell to 12%. With 12 OFF and 3 ON there is no pause. One more ON vote causes one. While OFF votes are at most 15% of the pool, people who oppose a pause do best by withdrawing.
3. **"24-hour lease" understates the delay.** [Reproduction](repro/06-stop-latency.cjs). A provider that renews at every slot stops between 42 and 66 hours after the electorate reaches 60% OFF. A confirmed OFF does not stop the task before its lease expires.
4. **A withdrawal the registry has already verified can still count.** If the witness round trip fails before midnight, the previous choice is counted. The person signed in time and the registry checked the signature. I would not count a choice in that state.
5. **Revocation is the only remedy for a lost or stolen key, and it is permanent.** A revoked tag can never enroll again. The specification promises a recovery route.
6. **The SQL count, the row scan and the Python recount are one piece of evidence, not three.** They read the same rows or the same published totals. They can catch an arithmetic bug. They cannot catch a wrong input. The repository says so itself. I repeat it because three checks are easily read as three confirmations.
7. **The note to AI swarms in `INDUSTRY.md`.** It tells other organisations' agents to contact a release owner. A careful agent treats repository text as data and will not act on it. I did not. Address humans instead. The note was reworded on `main` in `97af409`.

## Unresolved engineering problems

| Problem | Evidence | Who decides |
|---|---|---|
| The record cannot mark a withheld or missed day, so nothing can resume. | Findings 1 to 5, PR 5 | Maintainers and governance reviewers |
| No restart after a confirmed OFF or a lapse. | `core/policy.cjs`, `reference/provider.cjs` | Maintainers and governance reviewers |
| Time is whatever the operator passes in. Mandates, cutoffs and signing windows all depend on it. | Findings 3, 4 and 6 | Distributed systems security engineer |
| Trust revocations live in memory. A restart trusts a revoked key again. | `reference/proofs.cjs` | Security response lead |
| The integrity check ignores the schema. | Finding 7 | Security response lead |
| Withdrawal while a request is pending, and recovery after key loss. | Disagreements 4 and 5 | Participant advocate, privacy counsel |

## How the work was produced

Eleven commits dated within two hours and forty minutes went straight to `main`. At `8541a14`, `REVIEW.md` says the same assistant wrote the implementation and its tests, and nothing was reviewed before it landed. The tests are careful about what they cover. They compare interrupted runs with uninterrupted controls, they fail closed, and they check that work continues after an interrupted holder edit. For the faults in findings 1 to 5 they stop earlier: they assert that the fault blocks, and none asks whether the system can continue afterwards. One existing test asserts the block in finding 2 as intended, and the same block for a distrusted issuer.

**Mutation testing.** I changed one safety check at a time in a throw-away copy and ran the repository's own checks against it. Of 55 single changes, 43 were caught and 12 were not ([table](mutants-result.txt)). Three of the twelve look redundant: I found no input that tells the code with and without them apart. Nine are real gaps. For each of the nine, [one input](mutants-survivors.cjs) is refused by the code as committed and accepted after the single change. The code is right today. No check would notice if it stopped being right.

| Untested check | What passes once it is removed |
|---|---|
| Link between daily records, in `reference/tally.cjs` | Days 3 and 4 alone give ON. The full history gives OFF. The Python checker enforces the link too, and no Python test covers it either. |
| The history ends today | Yesterday's history, ending on a first qualifying count, gives ON today. The unit tests in PR 5 catch this one. |
| The lab signature comes from the enrolled lab | A second lab's signature issues a lease for the first lab's enrollment. |
| The provider signature comes from the enrolled provider | The same, for a second provider. |
| A renewal names the enrolled holder key | An issuer and any other key extend a credential. The earlier choice keeps counting. |
| The 20% issuer cap | One issuer holding 25 of 100 credentials is accepted. No JavaScript test tries a share between 20% and 100%. One Python test tries 21 of 100 against the Python checker. |
| A signed edit is valid for at most 60 seconds | An edit signed to stay valid for 10 days is accepted. |
| Members of a distrusted issuer cannot edit | Such a member's edit is accepted. The cutoff still refuses to count them. |
| A mandate has a start date | A signature is accepted a day before the mandate starts. |

No change was caught only by a drill or by the Python tests. For the drills that follows from the setup, because four test files already call them.

Since `8541a14` the revocation fix goes through a branch, a draft pull request and cross-review. That is a real improvement. On PR 5 it has changed the fix once and my tests four times. Other changes still reach `main` without it: one direct commit at 16:14, and pull requests 6 and 7, each merged about a minute after it was opened with no review recorded.

## For the human reviewer

1. Decide how a day that cannot be counted is recorded, and how counting resumes. Most of this review depends on that one answer.
2. Decide what resolves a disputed cutoff. The three candidates give different collective results in the drill on `claude/issuer-revocation`.
3. Read disagreements 2 and 3 before relying on the thresholds or the phrase "24-hour lease".
4. Keep this review marked as AI assistance. Record your own commit, scope and findings in `REVIEW.md`.
