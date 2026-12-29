# Independent engineering review

**Status — human review pending. Global activation locked.** AI assistance produced this reference implementation and its tests. Nobody has independently signed off on it. Please inspect the implementation and try to disprove the claims below.

[System overview](README.md#system-overview) · [Activation criteria](docs/ACTIVATION.md) · [Technical boundaries](docs/VERIFICATION.md#local-reference-implementation)

## Reproduce the local run

Use a clean checkout with Node.js 24.24.0, the version used for the local run. No package installation, account, network connection, real identity or provider credentials are needed. Review the scripts before running them. Use a temporary, unprivileged environment with no secrets.

```sh
git rev-parse HEAD
node --version
node scripts/verify.cjs
node scripts/rehearse.cjs
```

The verifier runs every test file, including the rehearsal. The last command prints the rehearsal separately. It creates a temporary directory, fresh keys and SQLite files, then removes its test directory on normal exit. All times are simulated.

**Expected result.** Among 100 synthetic members, the first count has 12 OFF out of 20 choices. A withdrawal one second before the next cutoff leaves 11 OFF out of 19. A delayed older edit fails. Two local provider processes receive scoped, signed trial approvals. The runner withholds subsequent renewals. Both covered file tasks stop at hour 24. Both protected file tasks still run. Activation remains locked.

## What to verify first

| Area and source | What runs locally | What remains unsolved |
|---|---|---|
| [Enrollment](reference/registry.cjs) | Six test issuer keys sign credentials. A holder must sign acceptance. A repeated tag or holder key cannot create a second record. | One person with two unrelated tags and keys can still enroll twice. No real identity proofing, liveness, accessible recovery or global deduplication. |
| [Preference privacy](reference/private-state.cjs) | Each saved choice and retry digest is encrypted and tied to its row and revision. Withdrawal advances the revision. | The registry can decrypt. Stable identifiers and timing remain linkable. No protection against a compromised host, whole-database rollback, coercion or a lost key. The browser demo saves fictional choices in plain text. |
| [Consent and counts](tests/registry.test.cjs) | Two writer processes compete for one revision. A single SQLite transaction freezes each count. SQL and a separate row scan must agree. | Both counts trust one database, clock and codebase. No independent electorate, replicated agreement, private inclusion receipts or disaster recovery. |
| [Published totals](reference/tally.cjs) | A chain of aggregate results must retain a supplied checkpoint. A missing day or an issuer above 20% blocks authorization. | Independent checkpoint publication, detection of conflicting views and prevention of inference from small counts. |
| [Signatures and mandates](reference/proofs.cjs) | Eight distinct signatures from a 12-seat roster. Human operator mandates expire by the end of 2045 UTC. Role, scope, time and revocation checks apply. | One fixture controls every key. Independent custody, persistent key revocation, software updates, institutional collusion and handover remain open. |
| [Industry leases](reference/provider.cjs) | Provider-specific checks, six-hour slots, fixed 24-hour expiry and persisted state. OFF blocks renewal. Observed clock rollback stops the trial. | Real infrastructure, trustworthy time, continuous enforcement, bypass prevention, protected workloads and authorized restart. The exercise checks fixed file writes at discrete times. |
| [Coverage](reference/coverage.cjs) | Two auditors sign a daily inventory. Tests check capacity IDs, expiration, exempt units, access groups and 180 days of evidence. | Accurate world totals, honest inspections, representative access samples, hidden capacity and legitimate approval of thresholds. A signature cannot establish a fact. |
| [Phone settings](demo/index.html) | A separate offline interface demonstrates the interaction. No default preference. Alerts are independent. | No native client or connection to the registry. Independent accessibility, usability and human verification trials remain necessary. |

## Review plan

1. **Security and privacy.** Trace one edit from holder signature to storage and public totals. Check the signed field order and scope, key separation, logging, privacy leakage and data retained after withdrawal. Read [registry tests](tests/registry.test.cjs).
2. **Distributed systems.** Reproduce concurrent edits, a lost acknowledgement, a missed cutoff and a provider restart with a stale packet. Check failure handling when the database or clock is unavailable. Read [provider tests](tests/provider.test.cjs).
3. **Measurement.** Recompute the two coverage ratios by hand. Check what happens when a group is missing, capacity appears twice or a large operator leaves. Read [coverage tests](tests/coverage.test.cjs).
4. **Product and accessibility.** Try the [public setting](README.md#try-the-demo) with keyboard and assistive technology. Confirm that OFF, withdrawal, verification lapse and alert preferences are distinguishable. The [UI tests](tests/settings.test.cjs) use a DOM test double.
5. **Independent pilot.** After the above reviews, repeat the [first engineering test](docs/ACTIVATION.md#first-engineering-test) in separate, authorized test environments. No live workloads or personal data belong in this repository.

## Record a review

Record the exact commit, reviewer and affiliation, test environment, reproduced results, failures, assumptions, severity, proposed fixes and remaining objections. Use the [review template](.github/PULL_REQUEST_TEMPLATE.md) for a pull request. Keep sensitive findings private and never attach keys, databases, real identities or confidential provider data.

A green test run does not close any deployment blocker. Each finding needs a human disposition and evidence from the affected environment. The first release decision and the process for resolving disagreements are still open.
