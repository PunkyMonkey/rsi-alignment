# Independent engineering review

**Human review pending. Global activation locked.** No independent sign-off is recorded. The same AI assistant wrote the reference implementation, the Python cross-check and the tests. They can share a mistaken assumption.

## Recovery handoff

**Lead reviewer needed — a security engineer with distributed systems experience.** Ask a provider reliability engineer to review lease expiry and protected workloads. Decide what evidence would permit service to resume after an interrupted write. Keep the trial synthetic until the team can demonstrate safe recovery.

At [baseline fc4729b](https://github.com/PunkyMonkey/rsi-alignment/commit/fc4729b04c6bc8ce0aefcbfc8b563e49c69e6adf) both files used to check freshness could come from the same backup. The trial now uses a separate service called a **witness**. It remembers the latest version and signs each confirmation.

| Synthetic case | Observed before | Observed with a current witness |
|---|---|---|
| A member withdrew OFF. Both registry files returned to their previous state. | One withdrawn OFF counted again. | The registry refused history, edits and cutoff. Restoring the matching current files produced zero choices. |
| A lease expired. Both provider files and the test clock returned to an earlier point. | The provider allowed covered work. | The provider issued no permission. The matching current files retained expiry. |

**Reproduce** with `node scripts/recovery.cjs` and `node --test tests/witness.test.cjs`. The drill uses disposable files and starts a separate local process for witness requests. Tests interrupt a withdrawal and a lease expiry between commits. A separate outage test removes a provider witness while the registry stays available.

**What remains open.** The witness can be ahead of the client after a crash. Processing then stops, even if the device retries. The witness stores a fingerprint and cannot rebuild the missing data. Restoring the witness along with the client could make both agree on an old state. One operator still controls the host and keys.

**Review decision.** Identify who retains independent recovery evidence and how to distinguish a lost acknowledgement from a lost write. Require a demonstration that recovery cannot restore withdrawn consent, extend a lease or cause a protected service outage. Record the exact revision and a recommendation to proceed, revise or stop. [Technical details](docs/VERIFICATION.md#recovery-witness)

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
python3 -B audit/recount.py --example
python3 -B audit/test_recount.py
```

The Node verifier includes the rehearsal and recovery drill. The separate rehearsal command prints its timeline. It creates fresh keys and temporary SQLite files, then removes the directory on normal exit. All times are simulated.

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
| [Recovery witness](reference/witness.cjs) | Each trial store has a separate signing key and version record. An outdated or unavailable witness blocks the affected operation. | Independent administration, accepted recovery evidence, outage tolerance and safe restart after an interrupted commit. |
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
