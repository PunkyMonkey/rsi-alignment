# Independent engineering review

**Human review pending. Global activation locked.** No independent sign-off is recorded. The same AI assistant wrote the reference implementation, the Python cross-check and the tests. They can share a mistaken assumption.

## Recovery handoff

**Decision needed before a larger trial.** A withdrawal interrupted *before* the witness accepts it can hold the whole registry across midnight. The next count requires the edit to finish. The next day’s edit requires the count to close. No one has approved a way to resolve that conflict.

| Owner | Decision or evidence requested |
|---|---|
| Distributed systems security engineer, lead | Reproduce the [midnight hold](tests/interruption.test.cjs). Design a way to isolate the affected request while preserving membership, every acknowledged withdrawal and all closed totals. |
| Consent and governance reviewers | Decide how an unresolved request affects the cutoff, the denominator and the person’s receipt. Document the appeal process. Code cannot settle those rights. |
| Provider reliability engineer | Repeat the [48-hour crash drill](docs/RECOVERY.md) with separate test operators, storage and clocks. Verify the last covered operation, original expiry and protected service continuity independently. |

**What changed since [3fd44e0](https://github.com/PunkyMonkey/rsi-alignment/commit/3fd44e03aa7850a093818c4c04ae37400f6a61c4).** Previously a lost reply after acceptance could stop the client indefinitely. With the exact local patch and a current signed witness, the client now completes that change automatically. In the local run the withdrawal survived two crashes and simultaneous retries. Both cutoffs counted zero choices. The lease stayed expired through hour 48. All 12 protected writes ran.

**Stop and preserve evidence** if the journal is missing or damaged, the witness is unavailable or inconsistent, or an edit cannot be resolved before cutoff. Never reset a witness, drop a member or extend a deadline to restore service. One operator still controls the trial. Coordinated rollback and loss of all current evidence remain open.

**Record one disposition** for the tested revision — proceed with another isolated trial, revise or stop. Include the steps, observed outcome, remaining assumptions and any objections. [Experiment log](docs/RECOVERY.md#experiment-log) · [Storage protocol](docs/VERIFICATION.md#recovery-witness)

[Industry handoff](INDUSTRY.md) · [System overview](README.md#system-overview) · [Activation criteria](docs/ACTIVATION.md) · [Technical boundaries](docs/VERIFICATION.md#local-reference-implementation) · [Automated checks](https://github.com/PunkyMonkey/rsi-alignment/actions/workflows/review.yml)

## Reproduce the local run

Read the scripts first. Use a clean checkout in an unprivileged environment with no secrets. The local runs used Node.js 24.24.0 and Python 3.12.16 with their standard libraries. No package installation or service credentials are needed.

```sh
git rev-parse HEAD
node --version
python3 --version
node scripts/verify.cjs
node scripts/rehearse.cjs
node scripts/recovery.cjs
node scripts/interruption.cjs
python3 -B audit/recount.py --example
python3 -B audit/test_recount.py
```

The Node verifier includes the rehearsal, backup drill and crash drill. Running the three scripts separately prints their timelines. Each uses fresh keys and temporary SQLite files. All times are simulated.

**Expected result.** Of 100 synthetic members, 12 of 20 active choices are OFF. A withdrawal one second before the next cutoff leaves 11 OFF out of 19 and breaks the pause streak. A delayed edit fails. Two provider processes receive signed trial approvals. The runner then withholds renewals. At hour 24, both covered file writes stop and both protected writes continue.

**Why the stop matters.** In this scenario the tally stays ON. Missing renewal evidence causes expiry. A separate [provider test](tests/provider.test.cjs) exercises a confirmed OFF. Neither result proves a real provider can stop, or that an existing service will stay available.

**Python cross-check.** The [read-only verifier](audit/recount.py) recalculates the trial result from [aggregate totals](audit/example.json) using exact fractions. Its [test suite](audit/test_recount.py) compares all 5,151 possible second-day counts in a 100-person pool after a qualifying first day. Agreement checks arithmetic and formatting. It cannot establish that the original totals, issuers, people or intentions were genuine.

## What deserves skepticism

- **Single trust domain.** One test harness supplies every key, the clock, the starting checkpoint and the data. Multiple processes and signatures do not establish institutional independence.
- **Defaults and representation.** Trial history starts ON. Insufficient turnout cannot establish a new OFF streak. A small verified pool can satisfy the participation rule. The initial mandate, outage rules, restart and representation requirements still need a legitimate public decision.
- **Scope of the gate.** Readiness examples can reach review only. Local trial permissions are created separately for fictional workloads. No production activation path exists.

## What to verify first

Start with the [shared trial policy](core/policy.cjs) and [expected examples](core/vectors.json). Verify the policy against the written requirements before reading the implementation tests. The browser and Node reference share this source, so their agreement is expected. Python implements the count separately. See the [module guide](CONTRIBUTING.md) for boundaries.

| Area and source | What runs locally | What remains unsolved |
|---|---|---|
| [Enrollment](reference/registry.cjs) | Six test issuer keys sign credentials. A holder must sign acceptance. A repeated tag or holder key cannot create a second record. | One person with two unrelated tags and keys can still enroll twice. No real identity proofing, liveness, accessible recovery or global deduplication. |
| [Preference privacy](reference/private-state.cjs) | Each saved choice and retry digest is encrypted and tied to its row and revision. Withdrawal advances the revision. | The registry can decrypt. Stable identifiers and timing remain linkable. No protection against a compromised host, coordinated rollback of client and witness, coercion or a lost key. The browser demo saves fictional choices in plain text. |
| [Consent and counts](tests/registry.test.cjs) | Two writer processes compete for one revision. A single SQLite transaction freezes each count. SQL and a separate row scan must agree. | Both counts trust one database, clock and codebase. No independent electorate, replicated agreement, private inclusion receipts or disaster recovery. |
| [Recovery witness](reference/witness.cjs) | One pending patch can repair the exact accepted version after a client crash. Missing evidence blocks recovery. | Unresolved requests at cutoff, host failure, independent administration, outage tolerance and coordinated rollback. |
| [Published totals](reference/tally.cjs) | The JavaScript and Python checks link daily totals to supplied checkpoints. A missing day or an issuer above 20% blocks authorization. | Independent checkpoint publication, detection of conflicting views and prevention of inference from small counts. |
| [Signatures and mandates](reference/proofs.cjs) | Eight distinct signatures from a 12-seat roster. Human operator mandates expire by the end of 2045 UTC. Role, scope, time and revocation checks apply. | One fixture controls every key. Independent custody, persistent key revocation, software updates, institutional collusion and handover remain open. |
| [Industry leases](reference/provider.cjs) | Provider-specific checks, six-hour slots, fixed 24-hour expiry and persisted state. OFF blocks renewal. Observed clock rollback stops the trial. | Real infrastructure, trustworthy time, continuous enforcement, bypass prevention, protected workloads and authorized restart. The exercise checks fixed file writes at discrete times. |
| [Coverage](reference/coverage.cjs) | Two auditors sign a daily inventory. Tests check capacity IDs, expiration, exempt units, access groups and 180 days of evidence. | Accurate world totals, honest inspections, representative access samples, hidden capacity and legitimate approval of thresholds. A signature cannot establish a fact. |
| [Phone settings](demo/index.html) | A separate offline interface demonstrates the interaction. No default preference. Alerts are independent. | No native client or connection to the registry. Independent accessibility, usability and human verification trials remain necessary. |

## Review plan

1. **Identity and privacy specialists.** Trace one edit from holder signature to storage and public totals. Check the signed field order and scope, key separation, logging, privacy leakage and data retained after withdrawal. Read [registry tests](tests/registry.test.cjs).
2. **Provider and distributed systems engineers.** Reproduce concurrent edits, a lost acknowledgement, a missed cutoff and a provider restart with a stale packet. Check failure handling when the database or clock is unavailable. Read [provider tests](tests/provider.test.cjs).
3. **Independent measurement and governance reviewers.** Recompute the two coverage ratios by hand. Check what happens when a group is missing, capacity appears twice or a large operator leaves. Read [coverage tests](tests/coverage.test.cjs).
4. **Accessibility specialists and participants.** Try the [public setting](README.md#try-the-demo) with keyboard and assistive technology. Confirm that OFF, withdrawal, verification lapse and alert preferences are distinguishable. The [UI tests](tests/settings.test.cjs) use a DOM test double.
5. **Independent pilot.** After the above reviews, repeat the [first engineering test](docs/ACTIVATION.md#first-engineering-test) in separate, authorized test environments. No live workloads or personal data belong in this repository.

## Record a review

Record the exact commit, reviewer and affiliation, test environment, reproduced results, failures, assumptions, severity, proposed fixes and remaining objections. Use the [review template](.github/PULL_REQUEST_TEMPLATE.md) for a pull request. Keep sensitive findings private and never attach keys, databases, real identities or confidential provider data.

A green test run does not close any deployment blocker. Each finding needs a human disposition and evidence from the affected environment. The first release decision and the process for resolving disagreements are still open.
