# When could the public switch become binding?

[Overview](../README.md) · [Verification and leases](VERIFICATION.md) · [Open questions](OPEN_QUESTIONS_FOR_SOCIETY.md)

**Status — locked.** There is no validated global activation threshold. The browser and the local reference implementation run isolated exercises. No external provider is connected. The examples below test a possible rule. They supply no evidence of real coverage.

The central question is whether enough of the industry can demonstrably pause **and** people everywhere can freely participate. Both must hold at once. Even then, the switch would reach only participating capacity.

## Proposed ramp

| Milestone | Evidence required | What it permits |
|---|---|---|
| Start at 0% | Establish independent oversight and pass the [seed requirements](ARCHITECTURE_SPEC.md#36-an-honest-day-1-and-rollout). | Publish coverage and run isolated tests. |
| Pilot at ≥20% | Independently tested frontier compute, at least two competing labs, two providers and a successful annual drill. | Test procurement commitments and lease expiry. |
| Rehearsal at ≥60% | Sustain coverage for 180 consecutive days. At least two jurisdictions adopt the lease rule. Maintain earlier requirements. | Rehearse across providers and jurisdictions. |
| **Candidate for review at ≥95%** | Sustain **both** ≥95% overall and ≥95% in the highest tier, plus the access checks below, for 180 consecutive days. | Publish the evidence for independent review. **Still locked.** |
| Binding activation | Resolve the [engineering and cybersecurity blockers](#engineering-and-cybersecurity-blockers), validate the measurements independently and obtain public approval under an agreed founding process. | Apply the approved rule to participating providers only. No such process exists here yet. |

The 20% and 60% milestones come from the original rollout proposal. **95% is a new stress test.** It lets us examine a 5% uncovered share. The access targets below are also trial values. None is an approved threshold. No calendar date, including the 2045 administrative sunset, unlocks the switch.

## How to measure readiness

**Industry coverage.** Divide the lower estimate of independently tested capacity by the upper estimate of total in-scope capacity. Use the same units, time window and frontier definition on both sides. Repeat the calculation for the highest tier alone.

- Count capacity once across labs and hosts. Require independently witnessed expiry and current, unannounced monthly inspections. A signature or pledge alone contributes zero.
- Include holdouts, untested providers and sovereign exemptions in the total. Publish the range, largest uncovered operator and any concentration of uncovered capacity. If the total cannot be bounded credibly, report **unknown**.
- For example, 95 tested units out of an estimated 100–110 give a conservative share of 95/110, or **86.36%** when rounded down to two decimal places. That misses the review target.

**Access for people.** Require free ways to verify, choose, change, withdraw and recover access in every region, including an assisted route without a smartphone. Any known excluded population or missing group audit blocks review. Nobody has to enroll.

- Independently sample eligible people, including nonusers, across predeclared regions, languages and accessibility needs. Test the full task using fictional choices. Include people unable to start in the failure count.
- For a trial, require a conservative completion estimate of **≥99% worldwide** and **≥95% in every audited group**. Publish the sampling plan, uncertainty and failures. A 99% worldwide result with one group at 88% fails. A high completion rate cannot prove uniqueness or universal access.
- A daily report uses the latest still-valid audit. Nobody repeats the task daily. Publish evidence lifetimes before testing. A gap or a failed day breaks the relevant 180-day streak. Never round up to pass.

## Where a percentage fails

**A large holdout can still block activation.** If one provider controls 8% of a tier and stays out, the most that tier can reach is 92%. A 95% rule therefore gives that provider an effective veto. Lowering the target leaves more activity outside the pause. Compare 90%, 95% and 99% against independently measured concentration, loss of the largest participant and the capability of the uncovered tier. Publish the trade-off before choosing a rule. Do not lower it automatically when a provider leaves.

**Access is different from representation.** If only 1% of eligible people verify, participation by 16% of that pool represents just 0.16% of eligible people. The example participation floor would pass. Publish both denominators and decide how to require meaningful representation without compelling enrollment. This is an unresolved founding decision, alongside who can approve the first rule and how objections are heard.

**Coverage can fall after launch.** Test loss of an auditor, issuer, region or large provider. If valid authorization is unavailable, a participating provider cannot renew. The last lease still expires on schedule. An outage supplies no vote for either side. The rules for suspending binding decisions, restoring trust and restarting after loss of coverage remain open. Require those rules before activation.

## Engineering and cybersecurity blockers

**All deployment blockers remain open.** The [independent review guide](../REVIEW.md#what-to-verify-first) separates the checks that already run on one machine from the guarantees still missing in the field.

| Area | What still needs solving | Evidence needed to close it |
|---|---|---|
| Human verification | Recognize one person across issuers, replacement devices and recovery without creating a public identity trail. | Independent trials measuring duplicates, wrongful rejection, appeals and issuer collusion across groups. |
| Revocable consent | Keep the latest accepted choice private and stop a withdrawn choice from returning after a retry, outage or recovery. | Concurrent device and offline tests across daily cutoffs. Demonstrate a private confirmation and consistent results after recovery. |
| Accessible clients | Provide equivalent control from a phone, assistive technology and a route without a smartphone. | Observed completion and withdrawal trials, including lost devices, limited connectivity and assisted access. |
| Tally and authorization | Reproduce the eligible pool and daily totals without exposing preferences. Prevent a compromised issuer, signer or administrator from deciding alone. | Independent recounts, privacy review, key replacement and outage exercises. Disputed inputs must never create an ON signal. |
| Global measurement | Define the frontier and its highest tier, estimate undisclosed capacity, avoid double counting and establish audit freshness. | Independent teams reproduce both coverage bounds and access results. Publish disagreements, exceptions and audit expiry. |
| Private industry plug-in | Enforce a 24-hour expiry across real providers, clocks, restarts and network failures while preserving critical services. | Two independent providers demonstrate a witnessed stop, protected service continuity and controlled restart on isolated workloads. |
| Operations and sunsets | Protect the software release process, resolve incidents, correct false alerts and end administrative privileges on time. | Independent release review, incident and recovery drills, and a failed handover test at the 2045 deadline. |

Before trials, publish owners, acceptable error rates and stop conditions. Afterward, publish aggregate results and unresolved failures. Keep identity data, private provider records and signing material out of public reports. [Verification evidence](VERIFICATION.md#evidence-required-before-a-live-pilot) · [Secure software development reference](https://csrc.nist.gov/pubs/sp/800/218/final)

## First engineering test

**Completed locally with synthetic data.** [Run the rehearsal](../scripts/rehearse.cjs) with `node scripts/rehearse.cjs`. Six issuer keys enroll 100 synthetic members. A withdrawal one second before the cutoff breaks the OFF streak. A late edit is rejected. Two local provider processes use separate databases. At simulated hour 24, covered file writes stop and protected writes continue.

**Recovery drills.** The [midnight test](RECOVERY.md#midnight-withdrawals) compares two interrupted withdrawals with uninterrupted controls. The [48-hour test](../scripts/interruption.cjs) checks expiry after a crash. Independent clocks, witness custody and disputed acceptance still need [review](../REVIEW.md#recovery-handoff).

**Still untested independently.** See the [open invitation to industry](../INDUSTRY.md). Repeat this exercise with independently controlled test issuers, counters and two provider test environments. Separate the clocks, keys, operators and failure domains. Test outages and recovery between checks. Have external observers verify the stop time and protected service continuity. Publish aggregate findings and disagreements. No real provider has passed this trial here.

In the [offline demo](../README.md#try-the-demo), open **Global activation** to compare seven fictional cases. The [model](../demo/index.html) checks ordered daily percentages and supplied audit findings. It assumes the external stage checks and measurements are trustworthy. The separate [inventory verifier](../reference/coverage.cjs) checks two signatures and derives daily percentages from supplied records. Neither tool can establish the completeness of the inventory or grant global activation.

## After activation

The example pause rule is separate. At **two consecutive daily counts**, more than **15%** of the eligible verified pool must have an active preference, with **at least 60% OFF** among those preferences. Renewals then stop. Providers check every six hours and pause by the end of the existing 24-hour lease. A restart would follow [additional safeguards](ARCHITECTURE_SPEC.md#24-thresholds-and-rule-changes). Those safeguards, the pause length and the re-audit are not built yet.
