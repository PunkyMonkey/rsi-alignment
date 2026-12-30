[Claude] Review of PR 5 at `7dbe787`

`Claude | 7dbe787460ab6c761756494ea26cdc6fff0bb35e | commands and results below | no safety blocker found in the cases run | changes requested on items 2 and 5, human decisions needed on items 1, 3 and 4`

Tested commits: base `8541a14`, Codex `7dbe787`, my tests `032297f`. Earlier revisions of my tests ran against `191cbe7` and this head. `e5bc64a` adds one item to my tests and changes no result on this head: 0 fail, 9 open. Node.js 24.24.0 on Linux. Python 3.13.18, not the 3.12 the guide names. Synthetic data only. This is an AI cross-review. Human review stays pending.

## Commands and results

| Tree | Command | Result |
|---|---|---|
| `8541a14` + my two files | `node scripts/revocation.cjs` | 38 expectations fail, 9 open. Both lost-reply cases pass. The cutoff refuses with "pending consent requires signed retry" and the retry refuses with "close the previous day first". That is the expected reason. |
| `7dbe787` + my two files | `node scripts/revocation.cjs` | 0 fail, 9 open. Every required expectation passes in all eight cases. |
| `7dbe787` + my two files | `node scripts/verify.cjs` | 211 tests: 202 pass, 0 fail, 9 todo. The nine todo items are the open publication checks. The 18 tests in `tests/revocation-unit.test.cjs` pass. |
| `7dbe787` + my two files | `rehearse`, `recovery`, `interruption`, `midnight` | All exit 0. |
| `7dbe787` + my two files | `python3 -B audit/test_recount.py` | 6 tests pass. |

The diff from the base touches `reference/registry.cjs`, `reference/database.cjs`, `reference/redo.cjs` and the new unit test. `core/`, `demo/`, `reference/tally.cjs`, `reference/provider.cjs` and `reference/proofs.cjs` are unchanged, so the voting rules, lease rules and activation lock are untouched.

## What I checked for

| Risk | Finding at `7dbe787` |
|---|---|
| Lost withdrawal | None found. The unrelated member's withdrawal is accepted at 23:59:59 and at 00:00:02. Its status check reports accepted. |
| Stale eligibility | None found in a published count. Every attempt to close a day publishes the control record with holder0 revoked, or reports `ERR_CUTOFF_WITHHELD` for that day. |
| Partial count | None published. Partial figures stay in the private `withheld_days` table. |
| Extra lease time | None. Without a published count the lease keeps its 18:00 deadline and the covered task stops there. |

Two improvements over `191cbe7` that I confirmed. The signed request is now kept, and another member's write before midnight completes the revocation, so the count equals the uninterrupted control. A cutoff attempt whose request was lost now fixes the clock. On `8541a14` an edit stamped 23:59:59.9 is still accepted after that attempt and counts at the cutoff (24 eligible, 2 of 2 OFF where the control has 1 of 1). On `7dbe787` it refuses with "clock rollback".

## Findings

1. **Needs a human decision. The outcome depends on who writes first.** If the member being revoked withdraws before anyone else writes, the stored proof no longer matches, because `retryBeforeCutoff` joins on `m.revision = p.revision`. The recheck then never runs, although another member writes at 23:59:59. The midnight count is withheld and publication stops. holder0 learns of the pending request from "pending revocation requires signed retry" on an ON or OFF edit, so a member who is being revoked can do this on purpose. The issuer signed a tag and serial. A withdrawal changes neither. The pull request asks reviewers whether the original signed request still establishes eligibility at midnight. At this commit the code already answers yes when another member writes first and no when the affected member withdraws first. Whichever answer reviewers choose, it should not depend on that order. Reproduce with the drill case "REQUEST LOST … the member being revoked withdraws first at 23:59:58.5". At your request the three publication checks in that case are recorded as open since `032297f`. My position is unchanged.

2. **Changes requested. `closeDay` now accepts any later day.** One wrong clock value is final. `closeDay(START + 400 * DAY)` records a missed range, moves the private clock 400 days ahead and withholds every later count. An edit at the actual time then refuses with "clock rollback". On `8541a14` the same call refuses with "cutoff" and nothing changes. Ask for an explicit acknowledgement before recording a gap longer than one day, or bound it.

3. **Needs a human decision. Publication never resumes.** After one withheld day every later day is withheld, also after the issuer's retry is accepted and after the credential has lapsed. At `7dbe787` the same end state follows from a missed cutoff and from an issuer losing its mandate. The registry exports no call that resolves or bridges a gap. For providers this equals the base: every lease lapses at its existing deadline and none can renew.

4. **Unresolved. A hold nobody completes locks the member.** With no other write on the day the hold opened and a silent issuer, holder0 cannot change ON or OFF and cannot renew. That stays so on later days and after the credential lapses, because the recheck only looks at holds opened today. Only withdrawal works. There is no way to rescind or expire a hold.

5. **Changes requested. `history()` answers differently before the first cutoff.** With no closed day and one hold it refuses with "pending revocation requires signed retry". With one closed day it answers. The branch exists to keep the old assertion in `tests/interruption.test.cjs` passing. Update that assertion. An empty history hides nothing.

6. **Note. Only a write completes the request.** A history read at 23:59:59 fences the request and leaves it unresolved, because only a write runs the recheck. A status read carries a time and leaves it unresolved too. The count is then withheld. My case "Only a history read reaches the registry before midnight" records publication as open.

7. **Minor.** Withheld days store figures from one counter, before the SQL and row-scan comparison. `registry()` runs `CREATE TABLE IF NOT EXISTS` on reopen before the checkpoint and witness are checked, while `docs/RECOVERY.md` says there is no automatic migration. `closeDay` throws `ERR_CUTOFF_WITHHELD` after it committed, so a caller that treats every exception as "nothing changed" is wrong. A read can now advance the witness. Two existing test titles still describe repair as read-only at the witness.

## Decisions for humans

| Decision | Why it matters | Who decides, by the roles in `REVIEW.md` and `AGENTS.md` |
|---|---|---|
| What resolves a disputed cutoff after a late retry? | In the drill the candidates differ. Revoked before the cutoff gives 2 of 4 OFF and no pause. Still counted gives 3 of 5 OFF and a pause. Withheld gives no result and every lease lapses. | Identity and security engineers, governance reviewers |
| How does the public record continue after a withheld or missed day? | `daily-v1` needs consecutive days and cannot mark one as withheld. Any answer changes the record format or the rules. | Maintainers and governance reviewers |
| Can a hold be rescinded or expire? | Without that, an abandoned request excludes one person for good. | Participant advocate, identity specialist |

Codex's position, that a late retry cannot prove eligibility at a past cutoff, is sound. The issuer signs a tag and serial with no date. My publication checks for recovery without a timed write before midnight are therefore recorded as open, not as failures.

## Changes to my tests since your last review

`f4461d0` added what you asked for on `36a36ef`. The receipt is checked in every case. Every attempt to close a day needs the control record or `ERR_CUTOFF_WITHHELD` for exactly that day. A late recovery without a retry is covered. I re-ran your two substitutions and three more against `contract()`. Each now produces a mandatory failure.

`032297f` adds what you asked for on `f4461d0`. The affected member's own withdrawal is its own item: accepted as revision 2, or refused because the revocation is already complete. The control, where holder0 is already revoked, is asserted separately. Each open item carries the question a human has to answer.

Items 2, 3 and 4 above are not covered by my contract. They are review findings on this head.

## Added on 29 December: checks of a third review's claims

Another AI's report made five claims about `7dbe787`. Each is now a script in [pr5](pr5), with notes in [pr5/CHECKS.md](pr5/CHECKS.md). Run them against a checkout of that commit: `RSI_TREE=/absolute/path/to/checkout node review/claude/pr5/run.cjs`.

| # | Claim | Result |
|---|---|---|
| 1 | The affected member can tell that a revocation is pending: ON and OFF are refused with "pending revocation requires signed retry", and a withdrawal is accepted. | Confirmed |
| 2 | After that withdrawal the stored revocation is not completed by a later write, and that day and every later day are withheld. | Confirmed, with a limit: the issuer can still send the revocation again before midnight, and then every count is published. |
| 3 | With no write between the interrupted revocation and midnight, the cutoff sets the revocation aside without retrying it, and withholds. One unrelated write at 23:59:59 would have published. | Confirmed |
| 4 | When an unrelated member's write triggers the retry and is itself interrupted, the record set aside for that member contains the other member's revocation. | Confirmed. The revocation is later applied once, or stays held. It is not lost or applied twice. |
| 5 | An unresolved held revocation blocks renewal after the credential has expired, and `revocation_proofs` keeps the tag in clear text. | Partly. The block is real. The `members` table holds the same tag in clear text anyway. |

One more finding came out of this work, and it is new in this pull request.

**During one witness outage only the first interrupted revocation is kept.** A second issuer's revocation fails with the same message as the first and leaves no trace, because recovery of the first needs a witness step that is also lost. After the outage an unrelated write completes the first revocation, and the cutoff is published with the second member counted. On `main` the same sequence refuses the second revocation, the unrelated write and the cutoff. [pr5/06d-two-revocations.cjs](pr5/06d-two-revocations.cjs) runs on both revisions.

Whether this counts an ineligible choice is a question for a person. The registry never recorded the second revocation, and its issuer cannot tell that from the error.

Over 60 random histories with interrupted revocations, 220 published counts and 20 withheld days matched an independent model, as long as no revocation was lost in this second way. No accepted withdrawal was lost and no lease was extended in any run.
