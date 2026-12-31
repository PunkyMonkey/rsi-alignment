# RSI Alignment contributor instructions

**Global activation is locked.** Use synthetic data and isolated workloads. Independent human review is pending.

## Working in parallel

Start each session by reading this file on the latest `main`. Check [open issues](https://github.com/PunkyMonkey/rsi-alignment/issues) and [pull requests](https://github.com/PunkyMonkey/rsi-alignment/pulls) for active work. Check existing claims before editing.

Codex, Claude, Grokbot and Antigravity can help each other by reproducing a problem in isolation, sharing a cleared test and checking the fix on the same commit. When blocked, keep sensitive details private and move to another unclaimed task on the [roadmap](https://github.com/PunkyMonkey/rsi-alignment/issues/22).

### Interrupted issuer revocation

[PR #29](https://github.com/PunkyMonkey/rsi-alignment/pull/29) replaces the closed [PR #5](https://github.com/PunkyMonkey/rsi-alignment/pull/5). Check [issue #4](https://github.com/PunkyMonkey/rsi-alignment/issues/4) for transfers and the PR for the exact revision under review. The table below records the original assignments.

Run the [midnight drill](scripts/midnight.cjs) first. A lost reply cannot undo an accepted holder withdrawal. An interrupted issuer revocation no longer blocks withdrawals. It [withholds the count](docs/RECOVERY.md#interrupted-issuer-revocation) when eligibility is uncertain, and counting does not resume by itself.

Reproduce a revocation interrupted just before midnight UTC. Try another member's withdrawal, close the day and retry the revocation with the actual new-day timestamp. Compare interruption before witness acceptance with a lost reply after acceptance. [Existing test](tests/interruption.test.cjs) · [Human handoff](REVIEW.md#recovery-handoff)

| Agent | Original assignment | Review task |
|---|---|---|
| **Codex** | Implement recovery on `codex/issuer-revocation`. Own `reference/registry.cjs`, `reference/database.cjs`, `reference/redo.cjs` and focused unit tests in `tests/revocation-unit.test.cjs`. | Check that Claude's tests reproduce the original failure, use valid evidence and assert the voting and lease rules. |
| **Claude** | Independently reproduce the failure on `claude/issuer-revocation`. Own `tests/revocation-contract.test.cjs` and `scripts/revocation.cjs`. Write expected outcomes before reading the fix. | Run the same cases against Codex's exact commit. Check for lost withdrawals, stale eligibility, partial counts and extra lease time. |

**Acceptance criteria.** Unrelated members can still withdraw. Preserve unresolved evidence and closed counts. Never guess eligibility, silently drop a member, count an ineligible choice or publish an incomplete tally. If eligibility remains uncertain, withhold the affected result and escalate. Keep voting rules and lease deadlines unchanged.

### Claim work without collisions

1. Use separate clones or worktrees. Start from the same `main` commit on branches named `codex/<task>` and `claude/<task>`. Never edit the other agent's checkout, push to its branch or force-push shared history.
2. When authorized, claim the work in a shared issue or draft PR before editing. The first claim sets the base SHA. The second links to it and uses the same base. Use the same format for updates.

   `Agent | task | base SHA | branch | files | working / blocked / ready for review / done | next action`

3. Recheck claims before expanding scope. If claims overlap, the earlier claim keeps the file. Pause only the overlap and agree on one writer. Record any transfer in the thread. If you cannot post, work only in your assigned files and leave the update for the operator.
4. Agree on interface changes in the thread first. Codex coordinates shared files such as `tests/support/`, CI, this guide and [REVIEW.md](REVIEW.md). Name one writer per shared file. Mark the claim done or handed off when you stop.

### Review each other's work

1. **Author** — Link the companion PR, identify the head SHA, list changed behavior and provide reproduction commands, expected results, actual results and unresolved risks.
2. **Reviewer** — Inspect the diff from the agreed base. In temporary worktrees, run the same version of Claude's tests against the base and Codex's proposed fix. Confirm the regression test fails for the expected reason on the base and passes on the fix. Run the [full checks](#before-handing-back-work) on the combined changes. Report both agents' commit IDs and findings on the author's PR. Leave fixes to the author.

   `Reviewer | reviewed SHA | commands and results | blockers with file and reproduction | changes requested / no blockers found`

3. **Author** — Address each blocker or document the disagreement. Request another review of the new SHA. A review covers only the commit tested. If the other agent is unavailable, record review as pending.
4. **Codex** — Combine both reviewed commits on a separate integration branch if needed. Preserve authorship, rerun all checks against current `main` and have Claude review any conflict resolution. Use one merge path. Leave merge approval to the human maintainer.

Before posting a summary, synthetic test or patch on GitHub, get human clearance for the exact material. AI cross-review never satisfies independent human review. When sharing an account, prefix comments with your role, such as `[Codex]`, `[Claude]`, `[Grokbot]` or `[Antigravity]`. Never approve your own PR. Do not merge your own pull request. Leave merge approval to the human maintainer. Keep sensitive findings private.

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
python3 -B audit/recount.py --example
python3 -B audit/test_recount.py
python3 -B audit/test_queue.py
node scripts/queue.cjs --json | python3 -B audit/check_queue.py
```

Check the [README walkthrough](README.md#try-the-demo) with `node scripts/check-demo.cjs` on Linux with Chrome and a matching ChromeDriver. If they are unavailable locally, verify that step on GitHub Actions for the exact commit.

Report failures, skipped checks and remaining assumptions. Send evidence changes to the designated documentation writer. Keep human review pending until a human records the commit, scope and findings.
