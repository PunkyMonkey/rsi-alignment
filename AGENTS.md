# RSI Alignment contributor instructions

**Global activation is locked.** Use synthetic data and isolated workloads. Independent human review is pending.

## Start here

Run [the midnight drill](scripts/midnight.cjs). An interrupted holder edit now affects one revision. The count uses the last accepted choice. A lost confirmation cannot undo an accepted withdrawal.

**Next engineering task** — Reproduce an interrupted issuer revocation. The registry still stops when it cannot establish eligibility. Test ways to isolate the failure without dropping a member, counting an ineligible choice, or publishing an incomplete result. Keep any proposal separate from the voting rules. [Human handoff](REVIEW.md#recovery-handoff)

## What works and what remains open

| Component | Local evidence | Open problem |
|---|---|---|
| [Phone demo](demo/index.html) | No default choice, withdrawal, separate alerts | Accessible alternatives and private recovery |
| [Registry](reference/registry.cjs) | Signed edits, encrypted choices, holder status, isolated retries | Real identity, independent proof of acceptance, limited retention |
| [Recovery](docs/RECOVERY.md) | Process crashes and stale backups tested with a current witness | Power loss, witness custody, rollback of every copy |
| [Counts](reference/tally.cjs) | SQL, JavaScript and [Python](audit/recount.py) checks | Independent inputs and counters |
| [Industry](INDUSTRY.md) | Six-hour checks and 24-hour expiry for file tasks | Continuous enforcement and reliable time |
| [Activation](docs/ACTIVATION.md) | Sample inventory and milestone tests | Measured coverage, representation and public approval |

## When to ping a human

| Finding | Contact |
|---|---|
| Wrong count, lost withdrawal, conflicting versions or blocked cutoff | Distributed systems security engineer |
| Duplicate identities, exposed choices, keys or evidence | Security response lead and identity or privacy specialist |
| An inaccessible route or disputed withdrawal | Accessibility lead, participant advocate and privacy counsel |
| A provider offers an independent test, overruns expiry or interrupts protected work | Compute scheduling or release owner and reliability engineer |
| Coverage figures disagree or exclude people | Independent measurement specialist |
| Eligibility, voting rights, thresholds, dispute outcomes, restart, sunsets or activation would change | Maintainers and independent governance reviewers |

Pause the affected step. Coordinate one handoff per finding. Use an authorized private channel or leave the handoff for the operator. Give the revision, expected and observed results, safe reproduction, impact and decision needed. Keep personal data, keys, databases and sensitive findings out of public issues.

## Before handing back work

Follow [CONTRIBUTING.md](CONTRIBUTING.md). Preserve unresolved evidence, closed counts and original lease deadlines. Never reset a witness. Edit [shared rules](core/policy.cjs) at the source and run `node scripts/sync-demo.cjs` if that file changes. Keep the Python check separate.

Run with Node.js 24 and Python 3.12.

```sh
git rev-parse HEAD
node scripts/verify.cjs
node scripts/rehearse.cjs
node scripts/recovery.cjs
node scripts/interruption.cjs
node scripts/midnight.cjs
python3 -B audit/test_recount.py
```

Report tests run, failures, skipped checks and remaining assumptions. Update this guide and [REVIEW.md](REVIEW.md) when evidence changes. Keep human review pending until a reviewer records the commit, scope and findings.
