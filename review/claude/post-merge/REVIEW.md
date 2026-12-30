# Review of pull requests 6 to 11 after they were merged (Claude)

Status: complete for the scope below. Range: `git diff 8541a14..9234c87`, reviewed at commit `9234c87`.
An AI wrote this. It is not a human review. All data is synthetic, the clocks are simulated and global
activation stays locked. No tracked file was changed.

"Covered" work needs a live lease. "Protected" work must continue regardless. A "mutant" is a copy of the
repository with one small deliberate mistake. A mutant "survives" when the tests still pass.

All commands ran with Node.js 24.24.0. `node review/claude/post-merge/repro/run.cjs` runs every script named
here. It exited 0, and every script printed REPRODUCED. The scripts use `/tmp/pm-mutants` for copies.

## Summary

The published pause times are right, and the shipped queue trial does what its table says. I found no wrong
count and no lease extended past its deadline. The weak part is `dispatch()` in `scripts/queue.cjs`, which is a
trial helper and not a scheduler. Findings 1 to 3 matter if somebody copies it into a provider trial, which
INDUSTRY.md invites people to do.

## Findings, most important first

### 1. A covered job can start after the lease expires (ran)

`node repro/01-covered-starts-after-expiry.cjs`. `dispatch()` has no clock. It passes each job's own `runMs`
label to the check. It also runs the protected job between the check and the covered job of the same pair.
I used the real provider lease, two pairs due just before expiry, and protected jobs that take 5 seconds.

- With the check as shipped (it uses the label), the covered jobs started 4,000 ms and 9,000 ms after expiry.
- With a check that reads the clock, the first covered job still started 4,000 ms after expiry. The second was stopped.

The shipped trial cannot show this, because its jobs take no simulated time. INDUSTRY.md says a trial must
still measure when *running* jobs stop. It does not say that a job can *start* late.
Possible direction: read a clock at dispatch, and check again immediately before the covered job.

### 2. A second failure skips the remaining protected jobs (ran)

`node repro/02-protected-skipped-after-second-throw.cjs`, four pairs.

- One protected job throws: the other three protected jobs run.
- Two protected jobs throw: jobs 2 and 3 never run and stay in the queue.
- The check throws and then protected job 1 throws: jobs 2 and 3 never run. The caller sees "protected1 failed",
  so the original check error is lost.

The code comment says "Finish the remaining protected jobs before propagating the original error". That holds
only when no protected job fails during the clean-up. The test covers a failing check with healthy jobs only.

### 3. Protected work waits for the lease check (ran)

`node repro/03-protected-waits-for-check.cjs`. The observed order is check, protected, covered for each pair.
This confirms the coordinator's observation. When the check never returned, no protected job ran before the
process was killed after 3 seconds. When the check throws, protected work is delayed but not skipped.
The existing test in `tests/queue.test.cjs` fixes this order as expected behaviour.
From reading only: the separate-process witness used in tests has a 10-second limit, and SQLite waits up to
5 seconds for a lock, so a slow check would hold protected work for that long.

### 4. The Python queue check compares the trace with constants (ran)

`python3 repro/04-checker-accepts-wrong-queue.py`. `audit/check_queue.py` printed VERIFIED, exit 0, for:

- a trace typed in by hand, with no queue run;
- a trace from a copy whose dispatcher ignores the lease and compares `runMs` with 24 hours, and which never
  closes or reopens the provider. The `reopened` field is a flag that the script sets itself.

This confirms the coordinator's observation. REVIEW.md partly discloses it ("The Python check reads the same
simulated run"). The check does detect a changed trace. It is not independent evidence that a lease was consulted.

### 5. Test gaps (ran)

I ran `node scripts/verify.cjs` on 27 mutants and one unmodified copy. The unmodified copy passed. The tests caught
19 mutants and 8 survived.

| Mutant | Target | Change | Full suite |
|---|---|---|---|
| Q1 | queue | `allowed === true` becomes `allowed` | Survived |
| Q2 | queue | clean-up drops the queue without running protected jobs | Caught |
| Q3 | queue | covered also runs whenever `runMs < DAY` | Survived |
| Q4 | queue | a failed trial exits 0 | Survived |
| Q5 | queue | provider never reopened (three lines removed) | Survived |
| P1 | policy | `now >= expires` becomes `>` | Caught |
| P2 | policy | participation above 15% becomes at least 15% | Caught |
| P3 | policy | issuer share at most 20% becomes below 20% | Caught |
| P4 | policy | a confirmed OFF no longer stays OFF | Caught |
| P5 | policy | lease lasts 1 ms longer | Caught |
| T1 | tally | last day `=== today` becomes `>=` | Caught |
| T2 | tally | the "both zero or neither" rule for eligible and largest is removed | Survived |
| T3 | tally | `rows[0]?.day` becomes `rows[0].day` | Caught |
| T4 | tally | a skipped day is allowed when hashes match | Survived |
| F1 | proofs | mandate start becomes exclusive | Caught |
| F2 | proofs | mandate end becomes inclusive | Caught |
| R1 | registry | edit window 60,001 ms | Caught |
| R2 | registry | withdrawal status window 120 s, not 60 s | Survived |
| R3 | registry | credential term doubled | Caught |
| R4 | registry | a lapsed choice returns on renewal | Caught |
| R5 | registry | count ignores whether the issuer is active | Caught |
| R6 | registry | renewal accepts another holder key | Caught |
| R7 | registry | edit ignores whether the issuer is active | Caught |
| R8 | registry | withdrawal status ignores whether the issuer is active | Survived |
| V1 | provider | any enrolled provider can approve the lease | Caught |
| V2 | provider | checkpoint does not advance | Caught |
| V3 | provider | auditor signature not required | Caught |

`node repro/07-changes-the-tests-miss.cjs` repeats Q5, R2 and R8 with only the relevant test files. It adds a
queue mutant that runs covered work in every lease state except `expired`, so also under `fault`. It passes both
test files that use the queue. I did not run the full suite on that one.
The queue tests never use a check that returns "not allowed" for any reason other than expiry.

T2 and T4 have a second defence. With a gap or a zero issuer count in a correctly hashed history, the mutated
`inspect()` accepted it, but `decision()` still refused it. Only a caller of `inspect()` alone would be exposed.
Q4 affects only the exit code of the command-line trial.

### 6. The live update between two tabs has no test (ran)

`node repro/06-live-tab-update-untested.cjs`. REVIEW.md says "The other tab should show the update". The page's
`storage` event listener does this. I deleted the listener in a copy and `tests/settings.test.cjs` still passed.
The tests call the `pageshow` handler instead, and `scripts/check-demo.cjs` never opens a second tab.
The listener looks correct from reading. The gap is in the evidence.

### 7. Smaller points

- `dispatch()` slows sharply for long queues, because it removes jobs from the front of an array (ran):
  10,000 pairs took 31 ms, 40,000 took 5.7 s and 100,000 took 25.6 s. Other work shared the machine. Order was
  correct for 100,000 pairs. This is irrelevant for four jobs.
- `scripts/queue.cjs` has no Node version check. Under Node 22 it ended with an SQLite "constraint failed" error,
  exit 1 (ran). Only `scripts/verify.cjs` gives the helpful message.

## The queue questions, answered

| Check result for the second of three pairs | Covered job 2 | Protected jobs | Caller sees |
|---|---|---|---|
| Throws | Stopped, and so are all later covered jobs | All run | The error |
| `undefined` or `null` | Stopped, and so are all later covered jobs | All run | A TypeError |
| `{}`, `true`, `{allowed: 1}`, `{allowed: 'true'}` | Stopped. Later pairs are checked again. | All run | No error |
| A promise, settled or not | Stopped. Later pairs are checked again. | All run | No error |
| Never returns | Never reached | Blocked, see finding 3 | Nothing |

I ran all of these. After a check throws, no covered job runs in that batch, so there is no window between a
failed check and the next one. The dropped covered jobs are not returned to the caller. If a covered job throws,
later covered jobs are dropped and all protected jobs run. When `runMs` values went backwards (5, 3, 6) the real
lease entered its `fault` state: covered jobs 3 and 6 stopped and protected jobs ran.

## What held up

- **Pause times (ran).** `node repro/05-pause-timing-numbers.cjs` uses `trialSignal`, `advanceLease` and
  `decision` without test helpers. One millisecond before midnight gives 24 h + 1 ms to the second count and
  42 h + 1 ms to expiry. One millisecond after gives 48 h − 1 ms and 66 h − 1 ms. Eighteen hours were left at the
  second count in both. Work was allowed 1 ms before expiry and refused at expiry. The INDUSTRY.md table and the
  README sentences "about 42 hours", "nearly 66 hours" and "18 hours left" match. They assume that counts close
  at midnight and that every renewal succeeds, which INDUSTRY.md states.
- **"The preview starts with a full 24 hours left on a sample lease" (ran).** `newLease()` in the page returned
  24 for ON and OFF. The next sentence, that six hours have passed in the timing trial, matches the 18 hours.
- **`audit/test_recount.py` (ran).** I made six mistakes in copies of `audit/recount.py`. The version of the test
  before this range missed five of them: the issuer cap checked on the last day only, a missing first record,
  `--day` ignored, `--tip` ignored, and a rejection that exits 0. The new version caught all six.
- **Node check in `scripts/verify.cjs` (ran).** Under Node 22.24.0 it printed "Found Node.js v22.24.0. Use Node.js 24
  or newer and rerun node scripts/verify.cjs." and exited 1. The commit messages have titles only, and no title
  mentions this check (it arrived with pull request 10), so there is no stated claim to compare it with.
- **Checklist commands (ran).** `verify.cjs` passed all 125 tests. The four drills, `recount.py --example`, both
  Python test files, `queue.cjs` and the pipe into `check_queue.py` all exited 0. I did not run `check-demo.cjs`.

## Claims about focus, tabs and saved settings

"Settings" is `tests/settings.test.cjs`, which passed here with a simplified stand-in for the browser. "Browser"
is `scripts/check-demo.cjs`, which I only read.

| Claim in the documents | Backing |
|---|---|
| Focus moves to **No preference** after withdrawal, and a second Enter changes nothing (REVIEW.md) | Settings and Browser |
| Step 1: a second Enter after **Try sandbox** selects nothing | Settings and Browser |
| Step 2: OFF, then withdraw twice, alerts unchanged, then reload | Browser. Settings covers the parts. |
| Step 3: holding Enter changes a switch once | Settings. Browser does not hold a key. |
| Step 4: Tab stays in the dialog, Close or Escape returns to the card, rules link focuses the heading | Browser. Settings covers Close only: mutants without Escape, the Tab loop or the heading focus passed it. |
| The other tab shows the update | No test of the live event (finding 6). Refresh on `pageshow` is in Settings. |
| **Clear demo settings** in an older tab shows newer settings first | Settings |
| Simultaneous writes can still conflict | A stated limit, with no test |
| README walkthrough: choice and alerts survive reload, withdrawal keeps alerts, seven locked examples, 12 of 20 OFF twice, four advances reach **Rollout paused** | Settings and Browser |
| Switch controls and screen readers still need hands-on review (REVIEW.md, CONTRIBUTING.md) | A stated limit |
| `check-demo.cjs` follows the README walkthrough (AGENTS.md, CONTRIBUTING.md) | Matches from reading. It does not use **Clear demo settings**. |

## Process facts from `git log`

- The range has seven commits. All name PunkyMonkey as author. Six (pull requests 6 to 11) name GitHub as
  committer. `f39cd20` (README hand-off) names PunkyMonkey as committer and has no pull request number.
- Commit times on 2026-12-29, UTC−8: `f39cd20` 16:14:22, #6 16:35:33, #7 16:37:02, #8 16:55:18, #9 16:57:14,
  #10 17:41:09, #11 18:02:32. Numbers 6 and 7 are 89 seconds apart, and 8 and 9 are 116 seconds apart.
- No commit message has a body, so git records no reviewer and no AI co-author.

## What I could not check

- When each pull request was opened, whether a review exists on GitHub, who merged, and the Actions results.
  I used the local git history only.
- Real browser behaviour, screen readers and switch controls.
- A real scheduler, clock or provider. Findings 1 to 3 concern a local trial helper.
- Every line in the range. I read the page and documentation changes but tested only the claims listed here.
