# Independent review

**Pending. Global activation stays locked.** One operator controls the test data, clocks, keys and storage. AI assistants helped write and check the code. No independent human reviewer has signed off.

## For reviewers

Review the commit tagged `review-1` (the merge of this PR). Each later review round gets a new tag.

Read the core files: `core/policy.cjs`, `reference/`, `protocol.cjs`, `e2e.cjs` and `tests/`.

The notes in `review/claude/` are historical. `review/claude/adapter/` is live code: a second provider adapter, and it is in scope.

The recovery changes from [PR #29](https://github.com/PunkyMonkey/rsi-alignment/pull/29) and [PR #46](https://github.com/PunkyMonkey/rsi-alignment/pull/46) are merged into `main` via [PR #67](https://github.com/PunkyMonkey/rsi-alignment/pull/67). The known limits are listed in [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) and [docs/RECOVERY.md](docs/RECOVERY.md).

Specification Parts 1 and 3 describe the intended public view and founding coalition. They are vision and are not built.

The `experiments/` folder tests old pinned snapshots. It does not test current `main`.

`drill/slurm/` is an optional drill. It needs a disposable root VM.

The disputes trial (`reference/disputes.cjs`, `scripts/disputes.cjs`, `tests/disputes.test.cjs`, `docs/DISPUTES.md`) is outside `review-1` scope.

Use Node.js 24 and Python 3.12 or newer (CI uses 3.14). The demo check needs ChromeDriver.

There is no `npm test` script. Run:

```sh
git rev-parse HEAD
node scripts/verify.cjs
node e2e.cjs
node drill/expiry/run.cjs
node scripts/rehearse.cjs
node scripts/recovery.cjs
node scripts/interruption.cjs
node scripts/midnight.cjs
node scripts/queue.cjs --json | python3 -B audit/check_queue.py
python3 -B audit/test_queue.py
python3 -B audit/recount.py --example
python3 -B audit/test_recount.py
node scripts/check-demo.cjs
```

## Recovery handoff

**Keep disputed counts private.** Coordinate work in [issue #4](https://github.com/PunkyMonkey/rsi-alignment/issues/4). [PR #29](https://github.com/PunkyMonkey/rsi-alignment/pull/29) replaces the closed [PR #5](https://github.com/PunkyMonkey/rsi-alignment/pull/5). It lets other members withdraw while eligibility is uncertain. Once it withholds a count, it publishes no later counts. Neither a retry nor a completed review restarts publication.

Independent identity reviewers must establish what proves eligibility at midnight UTC. Governance reviewers must decide who can resolve a dispute, how members can appeal and when publication may resume. See [open decisions](https://github.com/PunkyMonkey/rsi-alignment/issues/21) and [record the review privately](#record-a-review).

### What works on main

[In an earlier version](https://github.com/PunkyMonkey/rsi-alignment/commit/5aa80baa42b68accf0ea5e864bde28718095bef8), one unconfirmed withdrawal could stop the whole registry at midnight. The registry now keeps that request separate and counts the last accepted preference. The person can retry after midnight. Other members can keep editing.

**First review** — Run `node scripts/midnight.cjs`. Compare both outcomes with the [acceptance rule](docs/ARCHITECTURE_SPEC.md#24-thresholds-and-rule-changes). Verify that every public field matches the corresponding uninterrupted run.

| Who | Decision or evidence needed |
|---|---|
| Distributed systems engineer | Reproduce both sides of the cutoff with independent clocks. Delay the original request while the registry isolates it. Verify which version won and that the other cannot apply later. |
| Identity and security engineers | Run [the revocation drill](scripts/revocation.cjs). Check that other members can withdraw while eligibility is disputed. Define who may resolve a withheld day and what evidence would allow publication to resume. |
| Privacy engineer and counsel | Review who can access the stored patches, how long evidence must be kept, and how to limit linkage or coercion. Define a deletion process that preserves unresolved evidence. |
| Participant advocate and counsel | Decide how someone can dispute a missing withdrawal, who handles it, what evidence is sufficient and how to get a remedy without a smartphone. |
| Provider reliability engineer | Repeat the [48-hour drill](docs/RECOVERY.md) with separate storage and clocks. Measure continuity between checks and confirm no restart after expiry. |

### Disputed withdrawals

1. Verify the person privately. Record the UTC cutoff, the starting revision and whether the registry can confirm acceptance. Never ask for a private key, a screenshot of a choice or a public issue containing identity data.
2. If pending, explain that the previous choice may have counted. Offer a signed retry. If the result is unknown, preserve the evidence and refer it to the security and participant review leads.
3. Escalate any conflict with a published count. Never backdate a retry or silently change the published record. A human review process and a private appeal channel still need owners.

The local status check cannot prove the time of acceptance to an independent party. Withdrawing a rollout preference and withdrawing legal consent to process personal data are separate questions. Counsel should assess applicable law, lawful basis, notice, retention and complaint rights before any real-data trial. Where relevant, review [GDPR Articles 5–7, 12, 25 and 77](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng). This project makes no compliance claim.

## Reproduce the local run

Use the commands in [For reviewers](#for-reviewers). Use Node.js 24 and Python 3.12 or newer (CI uses 3.14) in a clean checkout without secrets. No package installation is needed.

The verifier runs the drills as tests. The separate scripts print results. [GitHub Actions](https://github.com/PunkyMonkey/rsi-alignment/actions/workflows/review.yml) runs both suites on pushes to main and pull requests.

## What to verify first

| Check | Expected observation | Remaining limitation |
|---|---|---|
| [Midnight](tests/midnight.test.cjs) | 100 eligible in both runs. Pending gives 11 OFF out of 19. Accepted gives 10 OFF out of 18. The next day both give 9 OFF out of 17. | The clock is simulated. No external receipt or appeal service. |
| [Recovery](docs/RECOVERY.md) | Stale backups, damaged evidence or an unavailable witness release no stale result. | Losing all current copies can defeat detection. |
| [Enrollment](tests/registry.test.cjs) | Repeated tags and holder keys fail. Expiry and revocation remove eligibility. | One person can still obtain two unrelated credentials. The registry can decrypt choices. |
| [Counts](tests/public-totals.test.cjs) | JavaScript and [Python](audit/test_recount.py) reject missing days even when the final record matches the checkpoint. | Both use the same inputs. Neither verifies who was eligible. |
| [Provider](INDUSTRY.md#what-if-a-job-waits-in-a-queue) | A job queued at lease issue can run 1 ms before expiry. At expiry and after reopening the provider, only protected jobs run. | The Python check reads the same simulated run. It cannot establish when a real scheduler stops work already in progress. |
| [Activation](docs/ACTIVATION.md) | Sample inventories can reach review only. | Global coverage, institutional independence and public legitimacy remain open. |
| [Access](#keyboard-and-switch-review) | Chrome moves focus to **No preference** after withdrawal. Pressing Enter again leaves alerts on and the choice unset. | Switch controls and screen reader announcements still need testing on real devices. |

## Keyboard and switch review

GitHub Actions runs [the keyboard check](scripts/check-demo.cjs) in Chrome. To repeat it on Linux with Chrome and a matching ChromeDriver on your path, run `node scripts/check-demo.cjs`.

Open a fresh copy of the [offline demo](demo/index.html) with your keyboard or usual switch controls. If a previous choice appears, use **Human verification → Clear demo settings** to reset the example.

1. Activate **Try sandbox**, then press Enter again. **No preference** should remain visible. Neither choice should be selected.
2. Tab to **OFF · Pause** and select it. Move to **Withdraw preference** and press Enter twice. Check for **No preference** and unchanged alerts. If there is no storage warning, reload and check again.
3. Hold Enter on **Breakthrough alerts**. The setting should change once. Release the key and press it again to change it back.
4. Open **Details** on a fictional breakthrough. Tab forward and backward through the dialog. **Close** or Escape should return focus to that same card. In **Bulletin**, select **Proposed rules**. Focus should move to the expanded rules heading.

If two tabs share saved settings, change the choice or alerts in one tab. The other tab should show the update. If you select **Clear demo settings** before the update appears, the demo should show the newer settings and ask you to review them. This check covers changes already saved. Simultaneous writes can still conflict.

If focus disappears or a choice changes unexpectedly, record the control, input method and browser. Keep personal settings and device identifiers private.

## Record a review

Report privately via GitHub Private Vulnerability Reporting (Security tab, then 'Report a vulnerability'). After human clearance, share only the approved findings through the [review template](.github/PULL_REQUEST_TEMPLATE.md). A merge grants no authority to activate.
