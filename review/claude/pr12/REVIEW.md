# Review of pull request 12 at 48247a9

**Where to run.** On this branch the scripts sit beside the code of `main`, which still has the old worker. Run them against a checkout of pull request 12: `RSI_TREE=/absolute/path/to/checkout node review/claude/pr12/run.cjs`. Claude's main session reran every script against `48247a9` before this was committed.

This is an AI review by Claude. It is not the independent human review. Base: 9234c87. "Ran" means I ran the command and saw the output. "Read" means I only read the code.

## Answer

The change is sound for what it sets out to do, and I found no blocker. In every case I ran, the worker did not start covered work when its last clock reading was at or past the deadline, and it attempted every remaining protected job once and in order after errors. Two of the three earlier findings are fixed and the third is partly fixed. What is left: nothing bounds how long a covered job runs, a clock that passes expiry and then steps back can still let covered work start, the returned record can say `allowed: true` for a job that never started, and three safety checks in the new code have no test.

## What dispatch() now does (read)

For each pair, in queue order:

1. It removes the pair from the queue and runs its protected job.
2. If an earlier step in this batch has thrown, it goes straight to the next pair.
3. It reads the clock, requires a whole number of zero or more, and gives that time to the provider's check. It no longer uses the job's `runMs` label.
4. If the result is exactly `allowed: true`, it requires a whole-number `expires`. It reads the clock again and requires that it has not gone backwards since step 3. It starts the covered job only if this second time is before `expires`.
5. It records the pair and the provider's result. Anything thrown in steps 1 to 4 goes on an error list instead.

At the end, one error is thrown unchanged. Several are thrown together as an `AggregateError`, a standard JavaScript error that holds a list, in the order they happened. With no error, the records are returned.

## The three earlier findings

The unchanged scripts 01, 02 and 03 all print NOT REPRODUCED on this head (ran). **That result alone is not evidence.** They pass no clock, so `dispatch()` uses the computer's real time against a synthetic lease, and 02 and 03 return no `expires`. I adapted them by adding a simulated clock and an `expires` field. The adapted scripts print REPRODUCED on the old worker, so they still detect the original problems.

| Earlier finding | State | Evidence (ran) |
|---|---|---|
| 1. Covered job starts after expiry | **Fixed** | `node 01-late-start-adapted.cjs`: with a 5 s protected job or a 5 s check, no covered job starts late. The control starts both. NOT REPRODUCED |
| 2. Later protected jobs skipped, first error lost | **Fixed** | `node 02-protected-skipped-adapted.cjs`: jobs 0, 1, 2, 3 are all attempted, and both errors are kept in order. NOT REPRODUCED |
| 3. Protected work waits for the check | **Partly fixed** | `node 03-protected-waits-adapted.cjs`: with a check that never returns, `protected0 check0` is printed and `protected1` never runs. A pair's own job no longer waits. Later pairs do. REPRODUCED. The pull request and INDUSTRY.md disclose this. |

## New findings, most important first

None of these blocks the merge in my judgment. All were run.

**1. A covered job may run past the deadline without limit.** `node 04-covered-runs-past-deadline.cjs` prints `{"argumentsGivenToCoveredJob":0,"coveredEndedMsAfterExpiry":17999999,"nextProtectedStartedMsAfterExpiry":17999999}`. A job started 1 ms before expiry ran for five simulated hours. The worker does not tell it the deadline, and the next protected job waited for it. This existed before the change. INDUSTRY.md says a trial must still measure when running jobs stop, but it names only a hanging check as a cause of delay. A long covered or protected job delays later pairs too.

**2. A clock that passes expiry and then steps back can let covered work start.** `node 05-clock-rollback-after-expiry.cjs` uses the real reference provider with readings of -10, +5, -5 and -4 ms from expiry. It prints `"providerStates":["issued","issued"],"coveredStarted":[1]`. The worker saw a time past expiry in pair 0 and still started covered work in pair 1. The provider stops when time goes backwards, but it is never told the worker's second reading, and the worker does not keep it. The other clock cases stop covered work: a step back within a pair gives `invalid start time`, a step back before the provider's last reading gives `fault`, and a forward jump gives `expired`. Remembering the latest reading across pairs would close the gap within one batch.

**3. The record can say allowed when the job did not start.** `node 06-result-says-allowed.cjs` prints `{"started":false,"resultAllowed":true,"recordFields":["jobs","result"]}`. This is new, because the second reading can now overrule the provider. `queueTrial()` is not affected, since it reads the job logs. Another caller could count work that never ran.

**4. Three safety checks and the default clock have no test.** See the table below. `node 13-changes-the-tests-miss.cjs --full` shows that the whole suite still passes without them.

**5. After an error the caller cannot tell what ran.** `node 07-no-record-after-error.cjs` prints `"coveredRan":[0],"leftInQueue":0,"fields":["message"]`. The records of finished pairs are lost, the queue is empty, and skipped covered jobs are not named. Several errors arrive under the general message "Queue dispatch failed", with the first one in `errors[0]`. The old worker also returned no records after an error (read).

**6. Jobs that return promises are not awaited or refused.** `node 08-asynchronous-jobs.cjs` prints `["covered0 starts","covered1 starts","dispatch returned normally","protected0 fails","protected1 fails"]`. The failures of the protected jobs never reach the error list. An asynchronous check never starts covered work. The code comment says the trial is synchronous, so this matters only if someone reuses the function.

**7. The trace checker cannot show that the fix is present.** `node 12-trace-checker.cjs` prints VERIFIED for the real worker, for a trace typed by hand, and for a worker with the new deadline check removed. The checker and the trial still agree. INDUSTRY.md now says that the checker cannot tell who produced the trace. The trial never moves its clock during a check, so its trace does not cover the second reading.

**8. Very long queues are slow.** `node 11-long-queue.cjs` prints `25,000 pairs: 684 ms   100,000 pairs: 10843 ms`. Four times the pairs took about sixteen times as long. The old worker behaves the same (665 ms and 10,183 ms), so this is not a regression, and the trial uses four pairs.

### Questions that found no problem (ran)

- `node 09-unusual-results.cjs`: twelve unusual provider results, such as `1`, `"true"`, `null` and a missing or infinite `expires`, never start covered work, and both protected jobs still run. The worker does trust any whole-number deadline, however far away.
- `node 10-all-failure-combinations.cjs`: `20736 combinations, 0 broken`. This covers every mix of protected, check and covered outcomes over four pairs. Protected jobs are attempted once, in order. No covered job in a later pair runs after an error, including after one failed check. All errors are kept in order.

## The pull request's own claims (ran)

- `node scripts/verify.cjs`: exit 0, 130 tests, 130 pass, 0 fail, 0 skipped.
- `rehearse.cjs`, `recovery.cjs`, `interruption.cjs`, `midnight.cjs`, `recount.py --example`, `test_recount.py` (9 tests), `test_queue.py` (5 tests) and `queue.cjs --json | check_queue.py`: all exit 0.
- With the old `scripts/queue.cjs` in a scratch copy, `node --test tests/queue.test.cjs tests/lease-timing.test.cjs` gives 4 pass and 5 fail. The failures are four new tests (slow protected job, expiry during the check, two protected failures, provider error hidden) and one existing test edited for the new order. The claim of four holds. A fifth new test, "only explicit permission", passes on both versions, so it guards existing behaviour.

## Test strength (ran)

Each row is one single-line change to a temporary copy of `scripts/queue.cjs`, tested with the two worker suites. The four missed changes also passed the full suite.

| Change | Result |
|---|---|
| Covered work may start exactly at expiry (`<=`) | Caught |
| No deadline check before the start | Caught |
| Reuse the first clock reading | Caught |
| Accept any truthy permission | Caught |
| Use the job label, not the clock | Caught |
| Keep doing covered work after an error | Caught |
| Stop at the pair after an error | Caught |
| Run each protected job twice | Caught |
| Take pairs from the back | Caught |
| Keep only the last error | Caught |
| Report errors in reverse | Caught |
| Report only the first of several errors | Caught |
| Wrap a single error | Caught |
| Accept a clock that steps back within a pair | **Missed** |
| Accept a deadline that is not a whole number | **Missed** |
| Accept an invalid first clock reading | **Missed** |
| Default clock always reads zero | **Missed** |

Thirteen of 17 are caught. The first three missed changes matter: in a scratch copy, covered work then started with readings 5 then 4, with `expires: Infinity`, and with a first reading of -1. The current code refuses all three.

## INDUSTRY.md, sentence by sentence

| Sentence | Matches the code? |
|---|---|
| The worker "runs each protected job first" | Yes within a pair. It does not run all protected jobs before all covered jobs, and the wording could be read that way. |
| It checks with the current time, then reads the clock again before covered work | Yes. The second reading happens only if the provider allows the work. |
| After a throw it skips remaining covered work, attempts every remaining protected job and reports the errors together | Yes. A single error is thrown as it is. |
| A check that never returns can delay later pairs | Yes, but incomplete. A long covered or protected job does the same. |
| The Python check cannot tell who produced the trace | Yes. |

## What I could not check

- I did not run the browser check, `scripts/check-demo.cjs`, as instructed.
- I did not look at GitHub Actions or the pull request page. I used the claims as they were given to me.
- I used Python 3.13.18. AGENTS.md names 3.12.
- All clocks were simulated except in the hanging-check and long-queue scripts. I did not test a real scheduler, real clock changes, power loss or a crash of the worker itself.

Run everything with `node run.cjs` on Node.js 24 (about one to two minutes).

Reviewer | 48247a9 | node scripts/verify.cjs 130 of 130 pass; other AGENTS.md commands exit 0, browser check not run; old worker fails 4 new tests and 1 edited test; 13 of 17 deliberate faults caught | blockers: none; follow-ups reproduced in review/claude/pr12/04, 05, 06 and 13 for scripts/queue.cjs | no blockers found
