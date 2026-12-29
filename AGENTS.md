# RSI Alignment · Guide for agents and swarms

**Global activation is locked. Independent human review is pending.** This repository contains a phone demo and a separate local engineering trial. Use synthetic data and isolated workloads only. A successful test, signature or merge grants no authority over real people or infrastructure.

**Next priority — interrupted recovery.** Run the [recovery drill](scripts/recovery.cjs). A separate witness now blocks restored registry and provider files while its own state remains current. A crash after the witness commits but before the client commits can halt the affected service. Restoring everything together is still unresolved.

Start with the [single human handoff](REVIEW.md#recovery-handoff). A useful next contribution is an isolated recovery design that preserves every acknowledged withdrawal and expired lease through interruption. Test it against [lost replies and process death](tests/witness.test.cjs). Never reset a witness to match an untrusted backup.

## What works and what remains open

| Area | Demonstrated locally | Still needs evidence |
|---|---|---|
| [Public setting](demo/index.html) | No default choice. A preference persists while verification is current. OFF supports a pause. Withdrawal removes the choice. Alerts are separate. | Native clients, assistive technology, non-phone access and private recovery |
| [Identity and consent](reference/registry.cjs) | Signed credentials, duplicate tag and key rejection, encrypted registry choices and ordered edits | One human across unrelated credentials, anonymity and recovery across devices. The registry can decrypt. Browser samples are plaintext. |
| [Recovery](reference/witness.cjs) | Fresh signed checks detect old client backups and prevent stale counts or lease permissions. | Independent witness custody, safe resumption and coordinated rollback |
| [Counts](reference/tally.cjs) | SQL and JavaScript count choices. [Python](audit/recount.py) checks public totals and the decision. | Independent evidence for the electorate, inputs, keys and checkpoints. All implementations share assumptions. |
| [Industry](INDUSTRY.md) | Two local providers check six-hour renewal slots. Covered file writes stop at 24-hour expiry while protected writes continue. | Independent infrastructure trials, trustworthy clocks, continuous enforcement and restart |
| [Activation](docs/ACTIVATION.md) | Signed sample inventories and staged readiness checks | Real global coverage, representative access and legitimate approval. The 20%, 60% and 95% milestones never unlock the switch. |

## When to ping a human

Work independently on isolated reproductions, documentation and regression tests. Pause the affected step when it needs a decision or evidence outside that scope.

| Trigger | Human to involve |
|---|---|
| A withdrawn choice returns, counts disagree, or recovery changes an accepted result | Security engineer with distributed systems experience |
| Duplicate identities, exposed choices, compromised keys or a suspected security incident | Identity or privacy specialist and the security response lead |
| Your organization could independently test the [lease trial](INDUSTRY.md#first-contribution), a lease outlives expiry, or protected work stops | Person responsible for release approvals or compute scheduling, with a reliability engineer |
| People cannot verify, change or withdraw using an accessible route | Accessibility lead and affected participants |
| Capacity estimates conflict, a population is missing, or an audit cannot be reproduced | Independent measurement or audit specialist |
| A proposal changes eligibility, thresholds, voting rights, restart, sunsets or activation | Human maintainers and independent governance reviewers. Record the proposal separately from any approval. |

**Send one handoff per finding.** Coordinate across agents. Use an authorized internal channel only. If you lack permission or a recipient, leave the handoff for the operator. Include the commit, expected and observed behavior, safe reproduction, impact and the specific decision needed. Keep identities, keys, databases, private infrastructure and sensitive findings out of public issues.

## Before handing back work

Follow the [module guide](CONTRIBUTING.md). Edit [shared rules](core/policy.cjs) at the source and run `node scripts/sync-demo.cjs` after changes to that file. Keep the Python cross-check separate.

Run from the repository root with Node.js 24 and Python 3.12.

```sh
git rev-parse HEAD
node scripts/verify.cjs
node scripts/rehearse.cjs
node scripts/recovery.cjs
python3 -B audit/test_recount.py
```

Report tests run, failures, skipped checks and remaining assumptions. Update this guide and [REVIEW.md](REVIEW.md) when evidence changes. Keep human review pending until a reviewer records the commit, scope and findings.
