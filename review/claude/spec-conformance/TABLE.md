# What the documents promise and what the code does

Written by Claude, an AI, against `main` commit 9234c87 on 29 December 2026. Independent human review is still pending. Every input was synthetic and global activation stays locked.

## Summary

I compared 99 promises, grouped into one row each.

| Classification | Rows |
|---|---:|
| implemented and tested | 45 |
| implemented, not tested | 7 |
| partly | 13 |
| document only | 26 |
| code differs | 8 |

- The documented local evidence is largely accurate. All 125 Node tests, the five drills and the 14 Python tests passed here, and the figures they print match the documents.
- The main gap is after a pause. The pause lengths, the restart rule and the re-audit in section 2.4 of the specification have no code. `core/policy.cjs:44` keeps a confirmed pause on permanently. INDUSTRY.md:85 says so openly, but README.md does not mention it.
- The most important new difference concerns withdrawal. The specification says people can withdraw at any time, but the registry refuses a withdrawal in three ordinary situations (script 01).
- A holder's agreement to enroll or renew carries no freshness check. A signature that was 50 days old was accepted (script 02).
- The 2045 deadline works in code, but only for a signer whom the operator's own list marks as human (probe P3).
- "Protected" work has no definition or guarantee in the provider module. The drills protect it by running it without asking the provider.

### How to read the table

**Documents.** SPEC is docs/ARCHITECTURE_SPEC.md, VERIF is docs/VERIFICATION.md, RECOV is docs/RECOVERY.md, ACT is docs/ACTIVATION.md and OPEN is docs/OPEN_QUESTIONS_FOR_SOCIETY.md. The number is the line.

**Evidence.** "Ran suite" means that I ran `node scripts/verify.cjs`, saw 125 pass and 0 fail, and read the named test. "Script" and "Probe" mean that I ran `NN-name.cjs` or that part of `90-probes.cjs`, and the outcome shown is what it printed. "Read" means that I only read the code. Where the code has nothing, "Read" means that I read and searched core, reference, scripts, audit and the demo without finding it.

**Known** marks an item already reported elsewhere, so it is only listed. The demo model is the script `protocol-model` in demo/index.html. It is separate from the registry and provider in reference/.

Run every script with Node.js 24: `node review/claude/spec-conformance/run.cjs`.

## Counting, pausing and restarting

| Promise | Stated | What the code does | Classification | Evidence |
|---|---|---|---|---|
| Participation must be above 15% and OFF at least 60% | SPEC:167, README:30 | `qualifies`, policy.cjs:22 | implemented and tested | Ran suite: "every possible tally in a 100-person electorate", "one more participant above 15%" |
| Two consecutive counts are needed, and a nonqualifying count breaks the streak | SPEC:167 | policy.cjs:39-46 | implemented and tested | Ran suite: "trial-v1 decision vectors" |
| Withdrawing can lower participation and affect a pause (known: not monotonic) | SPEC:166 | Behaves as the document says | implemented and tested | Ran suite: "exactly 60% OFF counts twice only when..." |
| A first pause lasts 7 days | SPEC:169 | No timer. A confirmed pause never ends | document only | Read policy.cjs:35-48. A test needs a dated pause start |
| A repeat within 30 days lasts 30 days, with an independent re-audit | SPEC:169 | No repeat, date or audit record | document only | Read policy.cjs:35-48 |
| Restart needs the timer, two counts at 60% ON and a fresh safety clearance | SPEC:168 | No restart, as INDUSTRY:85 admits (known) | document only | Ran suite: "confirmed OFF withholds renewal and cannot be undone" shows the latch |
| Changing one setting never restarts a lapsed lease | SPEC:168 | An expired lease stays expired | implemented and tested | Ran suite: "expiry survives restart and a fresh quorum cannot revive" |
| Changes accepted before midnight UTC count, and later ones wait | README:26, VERIF:81 | registry.cjs:82 and 184 | implemented and tested | Ran suite: "a cutoff orders edits, rejects rollback and freezes previous totals" |
| A closed result is never rewritten | SPEC:165, REVIEW:27 | Database triggers refuse update and delete | implemented and tested | Same test, "closed count" |
| Two counting methods must agree | VERIF:16 | SQL sum compared with a row scan, registry.cjs:208 | implemented, not tested | Read. A test must make one count differ, for example with a faulty `readChoice` |
| Python recounts without the registry | VERIF:38 | audit/recount.py | implemented and tested | Ran: "VERIFIED 2 aggregate days, Trial result ON"; 9 tests OK |
| An untrustworthy tally is marked unavailable | VERIF:89 | Closing the day fails with an error. No "unavailable" record exists | partly | Read registry.cjs:180-215. The withholding part works. Known: a missed day cannot be closed later |
| Totals are published without exposing individual choices | SPEC:165 | Rows hold totals only, but there is no minimum group size. VERIF:60 warns about small counts | code differs | Script 04 |
| No binding pause before activation, and a locked switch contributes nothing | SPEC:101, SPEC:164 | The demo model checks this. The registry and provider have no activation input | partly | Ran suite: "both activation gates are required". Read registry.cjs and provider.cjs |
| No live shadow poll while locked | SPEC:110 | Nothing in the registry prevents counting while locked | document only | Read registry.cjs |
| Pause covered work within about 42 to 66 hours (known) | README:32, INDUSTRY:41 | As stated | implemented and tested | Ran suite: "both thresholds reached 1 ms before/after midnight UTC" |

## Membership, issuers and recovery

| Promise | Stated | What the code does | Classification | Evidence |
|---|---|---|---|---|
| One entitlement per tag and holder key | VERIF:13, REVIEW:56 | registry.cjs:15 and 107 | implemented and tested | Ran suite: "one synthetic entitlement per tag and holder key across issuers" |
| One person has one preference across issuers and devices | SPEC:138 | Only equal tags or keys are detected, as SPEC:134 admits | partly | Read registry.cjs:89-108 |
| ON and OFF start unset | SPEC:102, README:24 | No default anywhere | implemented and tested | Ran suite: "no implicit ON or OFF" |
| People can withdraw at any time | SPEC:108 | Refused if the issuer was removed, the credential lapsed or the last day is not closed yet | code differs | Script 01. A lapsed choice no longer counts, but stays stored |
| An old request cannot restore a withdrawn choice | SPEC:138, VERIF:79 | Revision check, registry.cjs:128 | implemented and tested | Ran suite: "two writers race for one revision" |
| A retry of the last accepted edit in its window returns the same revision | VERIF:14 | True unless a verification renewal came between. Then it is refused | code differs | Script 06 |
| An edit window lasts at most 60 seconds | VERIF:14 | registry.cjs:120 | implemented and tested | Ran suite: "an edit window may last 60 seconds but no longer" |
| A status window lasts at most 60 seconds | RECOV:27 | registry.cjs:150 | implemented, not tested | Read. The test covers an expired window, not one of 60,001 ms |
| A fresh challenge bound to the action for enrollment, edits, withdrawal and revalidation | SPEC:141, VERIF:78 | Edits use a short window and revision. Enrollment and renewal use no challenge or window | code differs | Script 02 |
| Verification is renewed, for example every 90 days | VERIF:72 | At most 90 days per credential | implemented and tested | Ran suite: "issuance requires a trusted issuer" rejects 91 days |
| Early renewal keeps the choice, and a lapse needs a new choice | SPEC:106, SPEC:139 | registry.cjs:110 | implemented and tested | Ran suite: "a lapse clears consent on renewal" |
| An accessible recovery route for a lost or compromised device | SPEC:141, VERIF:157 | None. A new key for the same tag is refused, and the old choice keeps counting until lapse or revocation | document only | Probe P2. VERIF:14 lists this as open |
| Recovery after a revoked verification | SPEC:106 | None (known: revocation is permanent) | document only | Probe P2 |
| A private explanation and appeal for a participant | VERIF:88, REVIEW:27 | No appeal or reason record. REVIEW:27 says owners are missing | document only | Read registry.cjs |
| No issuer above 20% of "active" credentials | SPEC:140, OPEN:79 | Compared with eligible members, as VERIF:16 says (known) | code differs | Known, so no new script. policy.cjs:28 uses eligible |
| Sudden registration spikes trigger an issuer-level review | SPEC:140 | No spike check, flag or review state | document only | Probe P1: one issuer added 20 members in one millisecond and the decision stayed ON |
| Several credential routes, civic sign-up and vouching | SPEC:136, SPEC:142 | None | document only | Read |

## Leases, signers and providers

| Promise | Stated | What the code does | Classification | Evidence |
|---|---|---|---|---|
| Leases last 24 hours | SPEC:147, sample SPEC:191-194 | They end 24 hours after the start of a six-hour UTC slot, as VERIF:26 says, so a first lease lasts over 18 and up to 24 hours | code differs | Script 05 |
| Renewal every six hours, only while ON | SPEC:147 | policy.cjs:72-77 | implemented and tested | Ran suite: "trial-v1 lease vectors" |
| Missing evidence adds no time | SPEC:148, VERIF:26 | As stated | implemented and tested | Ran suite: "a missing check, failed inspection, stale signal or hold" |
| Eight distinct seats of a 12-seat roster must sign | SPEC:259, VERIF:24 | proofs.cjs:70-76 | implemented and tested | Ran suite: "8 distinct authorized council seats" |
| ON also needs lab, provider, evaluator and inspector | SPEC:151, INDUSTRY:84 | provider.cjs:28-34 | implemented and tested | Same test |
| OFF stands without those four | SPEC:151, VERIF:26 | provider.cjs:28 | implemented and tested | Ran suite: "confirmed OFF withholds renewal", whose packet has no private signatures |
| Signers have no discretion over the outcome | SPEC:259 | The provider recomputes the result. Five signers can still block it, as SPEC:266 says | partly | Read provider.cjs:25. No deadline or default rule |
| Only the exact enrolled scope can renew | SPEC:218 | provider.cjs:56 | implemented and tested | Ran suite: "a packet cannot move to another provider" |
| The renewal request has exactly four fields | VERIF:134 | The demo uses four. The reference provider needs a fifth, the lab, as VERIF:24 and INDUSTRY:81 say | code differs | Script 03 |
| Expiry and clock rollback are final | VERIF:26 | As stated | implemented and tested | Ran suite: "backward clock latches a fault" |
| Reopening preserves the final states | INDUSTRY:87 | Stored in the lease row | partly | Expiry is tested. A reopened OFF state has no test, but Probe P7 shows that it holds |
| Covered rollouts pause or return to the last cleared baseline | SPEC:147 | The local task is refused. No baseline exists | partly | Ran suite: "signed local rehearsal stops covered writes" |
| Compute-level capacity is bound across names and partners | SPEC:155-160 | Capacity is one signed text field | document only | Read provider.cjs:9-14 |
| Binding tiers shown per participant | SPEC:149 | Static text in the demo | document only | Read demo/index.html |
| Safety hold stops renewal | VERIF:119 | An absent evaluator approval withholds renewal. The current lease keeps running | implemented and tested | Ran suite. Probe P9: still allowed, 18 hours left |
| Unplug notice, blackout, no exit during a pause, exit inspection | SPEC:326-330 | None | document only | Read |

## Protected work

| Promise | Stated | What the code does | Classification | Evidence |
|---|---|---|---|---|
| Critical services, safety evaluation and monitoring stay operational | SPEC:147, SPEC:280 | The provider does not know about protected work. The drills write it first, without a check | partly | Ran drill: 12 of 12 protected writes. Read worker.cjs:58 |
| A failed provider check does not stop protected jobs | INDUSTRY:85 | `dispatch` in scripts/queue.cjs:11 | implemented and tested | Ran suite: "a failed check stops covered work but lets every protected job finish" |
| An auditable boundary defines protected work | OPEN:139 (goal) | The caller chooses the label. Nothing checks it | document only | Read queue.cjs:47-51 |

## Sunset rules and the council

| Promise | Stated | What the code does | Classification | Evidence |
|---|---|---|---|---|
| Human administrative access ends by December 31, 2045 | README:65, SPEC:53 | Ends at 2046-01-01 00:00 UTC for entries marked `human:true` | partly | Ran suite: "early handover", "one key cannot occupy two seats". Probe P3: the same key marked `human:false` still signs |
| Human voting continues after the deadline | SPEC:53 | It continues unless an issuer is marked human | implemented, not tested | Probe P4: works with `human:false`. With `human:true` the cutoff is refused (known issuer effect). A test needs a registry spanning the date |
| A duty transfers as soon as tests pass, and access is removed | SPEC:51 | Demo function `taskAt` only. The reference trust list has no transfer | partly | Ran suite: "early handover ends manual access" |
| Without validated automation, the task pauses | SPEC:52 | Demo `taskAt` returns "paused" | implemented and tested | Same test |
| At expiry the fallback applies unless voters ratified a successor with an end date | SPEC:42 | Demo `ruleAt` | implemented and tested | Ran suite: "amendment renewal needs prior ratification" |
| The fallback must be valid and cannot restore an expired power | SPEC:40 | `ruleAt` accepts a true or false flag from the caller | partly | Read demo/index.html:724-730 |
| Every amendment has an expiry, a fallback and a vote | README:67, SPEC:170 | No ratification code. The trial policy itself has no expiry date | document only | Read policy.cjs |
| Handover or rule expiry cannot extend a lease | VERIF:149 | Lease code takes no such input | implemented, not tested | Read policy.cjs:52. The nearest test covers operator access, not leases |
| Council terms last at most three years | SPEC:258 | Any end date is accepted, limited only by 2045 | document only | Probe P3: an 80-year mandate was accepted |
| Four equal groups of three | SPEC:146, SPEC:256 | Twelve seats with no group field | document only | Read proofs.cjs:49-58 |
| Lottery, conflict screening and two seats per country | SPEC:257-258 | None | document only | Read |
| Removal by 7 of the other 11, or by recall | SPEC:260 | `revoke` needs no vote and is forgotten when the process ends | document only | Read proofs.cjs:77 |
| All 12 seats are filled before the first binding lease | SPEC:261 | Twelve entries must exist, even if some are expired or removed | partly | Read proofs.cjs:72 |

## Privacy, storage and records

| Promise | Stated | What the code does | Classification | Evidence |
|---|---|---|---|---|
| No names, faces, biometrics or ID numbers are stored | SPEC:137 | No such columns, but the tag may be any token of up to 96 characters | implemented, not tested | Probe P10 lists the columns. A test could fix the allowed columns |
| The choice is encrypted and bound to its record | VERIF:15 | private-state.cjs | implemented and tested | Ran suite: "private values are sealed at fixed length", "the private field independently checks" |
| Public history holds totals only | SPEC:165, VERIF:83 | Seven fields, including the largest issuer's count | implemented and tested | Ran suite: "public history contains aggregates only" |
| Retention limits | REVIEW:19, VERIF:178 | Nothing is ever deleted. RECOV:53 says no period is approved | document only | Probe P10: a lapsed member's row remained after 100 days |
| The witness receives no choices or keys | VERIF:54 | Requests carry digests and counters only | implemented, not tested | Read witness.cjs:36-43. A test could inspect every request |
| A public, append-only log of leases, signatures, amendments and access changes | SPEC:174 | Only chained daily totals | partly | Read tally.cjs. Everything except totals is missing |
| The demo saves no proof or identifier, and Clear removes both entries | VERIF:93 | As stated | implemented and tested | Ran suite: "reload restores only the sample choice", "clearing an older tab" |

## Crash recovery

| Promise | Stated | What the code does | Classification | Evidence |
|---|---|---|---|---|
| An unaccepted withdrawal leaves the old choice, and others can continue | RECOV:11 | As stated | implemented and tested | Ran midnight drill: 11 of 19, then 9 of 17 |
| An accepted withdrawal with a lost reply counts | RECOV:12 | As stated | implemented and tested | Ran midnight drill: 10 of 18, then 9 of 17 |
| Status answers are pending, accepted or unknown, for the holder only | RECOV:27-29 | registry.cjs:145 | implemented and tested | Ran suite: "status is private, purpose-bound, time-limited" |
| An unconfirmed revocation stops the registry | VERIF:48 | As stated | implemented and tested | Ran suite: "interrupted credential revocation blocks edits" |
| Restored old files release nothing while the witness is current | RECOV:44 | As stated | implemented and tested | Ran recovery drill: two BLOCKED lines |
| Crashes and four fresh packets cannot extend a lease | RECOV:49 | As stated | implemented and tested | Ran interruption drill: no covered writes from expiry |
| The journal allows a 1 MiB patch | RECOV:53 | redo.cjs:9 and 22 | implemented, not tested | Read. A test needs a patch one byte above the limit |

## Coverage and activation

| Promise | Stated | What the code does | Classification | Evidence |
|---|---|---|---|---|
| No result can activate the switch | README:5, ACT:16 | The highest stage is "review" | implemented and tested | Ran suite: "each sample reaches only the proposed milestone" |
| 20%, 60% and 95% stages, the latter two for 180 days | README:38-43 | policy.cjs:96-123 | implemented and tested | Ran suite: "180 consecutive daily reports must sustain 60%" |
| Two labs, two providers, a drill, two jurisdictions and seed conditions | ACT:13-15 | Caller-supplied flags (known) | partly | Read policy.cjs:108-114 |
| 99% worldwide and 95% per group, with free routes | ACT:32 | policy.cjs:117-121 | implemented and tested | Ran suite: "a single below-target day, missing route" |
| Lower estimate over upper estimate, rounded down | ACT:23, ACT:27 | 95 of 110 gives 86.36 | implemented and tested | Ran suite: "uncertainty in the total" |
| Two auditors sign, and inspections lapse after 30 days | VERIF:30 | coverage.cjs:38 and 53-56 | implemented and tested | Ran suite: "two distinct auditors", "exempt, untested, uncertain and stale" |
| Publish the range and the largest uncovered operator | ACT:26 | Percentages only | document only | Read coverage.cjs:57 |
| A permanent three-part coverage strip | SPEC:176-179 | One fictional sentence in the demo | document only | Read demo/index.html, "Who would the switch reach?" |
| Unannounced inspections, rotated auditors, breach badges and loss of plugged status | SPEC:175, SPEC:287-289 | None | document only | Read |

## Public view, institutions and evidence claims

| Promise | Stated | What the code does | Classification | Evidence |
|---|---|---|---|---|
| Three detail styles from one record | SPEC:83-89 | Present in the demo | implemented and tested | Ran suite: "the three detail styles show the same example" |
| Every detail view names the evaluator's signed verdict and links to the summary | SPEC:93 | No style shows either | code differs | Script 07 |
| Alerts never change the preference | SPEC:120 | Separate storage keys | implemented and tested | Ran suite: "one setting persists across reload" |
| One alert a day, quiet hours, text or print routes and corrections | SPEC:75, SPEC:122-124 | No delivery code. The demo states the cap as text | document only | Read |
| Headline checks, cooling-off and evaluator rotation | SPEC:71-76 | None | document only | Read |
| World Switch Day drill each January 1 | SPEC:112, README:59 | A demo sandbox exists, but no scheduled drill | document only | Read |
| Foundation, stichting, funding caps, buyer clauses, bonds and the 24-month rule | SPEC:238-303 | None | document only | Read |
| ACTIVATION "Completed locally" run | ACT:61 | 100 members, streak broken, late edit rejected, stop at hour 24 | implemented and tested | Ran rehearse.cjs: the output matches each claim |
| AGENTS.md evidence table, six rows | AGENTS:46-53 | Each local claim has a matching test or drill | implemented and tested | Ran suite and all drills |
| REVIEW.md checks, first six rows | REVIEW:54-59 | As stated | implemented and tested | Ran suite: midnight, recovery, registry, public totals, queue and ramp |
| REVIEW.md keyboard check in Chrome | REVIEW:60 | A script exists and CI runs it | implemented and tested | **Not confirmed here.** check-demo.cjs failed to connect. See the last section |

## Behaviour that no document mentions

1. **A removed signer can spoil a valid packet.** Eight valid signatures plus a ninth from a removed seat are refused, while the same eight alone renew the lease (Probe P5). Extra signatures therefore carry a risk.
2. **A provider that joins during a confirmed pause is closed for good.** Its first check returns "off". One millisecond later it is "expired", although it never held a lease (Probe P6).
3. **A provider is not told why renewal was refused.** Every rejected packet returns only "withheld" (read provider.cjs:61-64). The browser demo does give reasons.
4. **An interrupted enrollment is dropped silently.** After a lost connection before acceptance, the member was not eligible at the next count (Probe P8). RECOVERY.md covers holder edits, revocations and provider checks, but not enrollment. No status request exists for it.
5. **A member cannot change issuer or key.** A renewal needs the same issuer, the same key and the next serial number (read registry.cjs:107). For the key, Probe P2 shows the refusal.
6. **After a withdrawal, a verification renewal turns its status from "accepted" to "unknown".** The withdrawal still holds (script 06). RECOVERY.md:29 names only a later edit as an example.
7. **All members share one clock reading.** If the service clock runs ahead and then returns, everybody's requests fail until it catches up (read registry.cjs:81; the refusal is covered by "a cutoff orders edits").
8. **An issuer's signed revocation has no time limit.** It stays usable until the serial number changes (read registry.cjs:168-174).

## Who would have to decide

This review recommends no rule or threshold. AGENTS.md:64 assigns changes to eligibility, restart, sunsets and thresholds to the maintainers and independent governance reviewers. That covers withdrawal in script 01, the restart procedure and the 2045 marking. The identity and privacy specialists named in AGENTS.md:60 and REVIEW.md:18-19 would need to decide enrollment freshness, lost keys and small published counts. The maintainers can settle whether the document or the code is right in scripts 03, 05, 06 and 07.

## What I could not check

- **The Chrome walkthrough.** `node scripts/check-demo.cjs` stopped with "connect ECONNREFUSED 127.0.0.1". ChromeDriver 159 printed "started successfully on port 0" in this container, and the script reads the port from that line. A scratch copy with a fixed port then failed because Chrome exited at startup. I did not weaken Chrome's sandbox to continue. I also did not look at the GitHub Actions result.
- **Python 3.12.** The documents ask for 3.12. This machine has 3.13.18, and all 14 Python tests passed on it.
- **Anything outside one machine.** Independent clocks, keys, auditors, real providers, power loss, accessibility with real devices and the legal claims cannot be tested here.
- **Absence.** "Document only" rests on reading and searching the files. Several institutional promises are grouped into one row, so the counts are counts of rows and not of individual sentences.
