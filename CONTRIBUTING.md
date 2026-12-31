# Contributing to RSI Alignment

[Industry invitation](INDUSTRY.md) · [Independent review](REVIEW.md) · [Open questions](docs/OPEN_QUESTIONS_FOR_SOCIETY.md)

Start with a small example that someone else can reproduce. A failed assumption, a usability finding or a clearer rule can be as useful as new code.

## What belongs in the foundation?

The [trial policy](core/policy.cjs) contains deterministic decisions. It takes values and returns results. It has no storage, network, device, account or key access. It cannot activate the global switch. The [portable examples](core/vectors.json) show expected behavior in a language-neutral format.

Keep evidence collection and enforcement outside the policy. A new implementation can use another language or storage system. It must make its assumptions explicit and show how it handles missing information.

| Change you want to make | Start here | Demonstrate |
|---|---|---|
| Improve the public setting | [Offline interface](demo/index.html) | No default consent, accessible withdrawal and separate alerts |
| Verify credentials or signatures | [Trust and proof checks](reference/proofs.cjs) | Reject the wrong role, action, time window or signing key |
| Store revocable consent | [Registry](reference/registry.cjs) and [database](reference/database.cjs) | Preserve withdrawals under retry, concurrent edits and recovery |
| Check recovery | [Crash drill](docs/RECOVERY.md) and [midnight tests](tests/midnight.test.cjs) | Complete only an accepted patch. Reject stale backups, ambiguous edits and lease extensions |
| Reproduce a result | [Public tally](reference/tally.cjs) and [Python verifier](audit/recount.py) | Reject incomplete histories and reproduce the decision from a separately held checkpoint |
| Check an inventory | [Coverage verifier](reference/coverage.cjs) | Keep exempt and untested capacity outside the numerator. Reject duplicate units and missing groups |
| Build a provider adapter | [Industry handoff](INDUSTRY.md#adapter-contract) | Preserve expiry across restarts and keep a protected test task running |

These are source modules with explicit calls. There is no runtime plug-in loader, production API or stable wire protocol. An adapter must establish trust in its own inputs. A string saying ON, a successful demo or a passing percentage provides no authority.

## Working with the rules

- The trial starts with an assumed collective ON and no personal choice. Two consecutive qualifying OFF counts stop renewal. Missing or invalid counts cannot grant a new lease.
- The demo and reference use the same JavaScript policy. Run `node scripts/sync-demo.cjs` after editing it. This keeps the downloadable demo in a single file. The tests detect a stale copy.
- The Python checker implements the arithmetic separately. Keep that implementation independent. If changing a rule, explain its purpose, who it affects, what happens to earlier records, and how the proposed rule expires or reverts. Update the examples and tests together.
- Treat `trial-v1` as experimental. Propose a new version for incompatible changes. A merged pull request never grants permission to activate the switch.

In the [examples](core/vectors.json), daily rows use integer UTC day numbers. The lease examples start with no authorization and express time in hours from a six-hour boundary. Multiply hours by 3,600,000 for the JavaScript interface. A null signal means missing authorization. Start each trace with a fresh state.

## Before a pull request

Use Node.js 24 and Python 3.12. No third-party packages are required.

```sh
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

Run `node scripts/check-demo.cjs` on Linux with Chrome and a matching ChromeDriver, or check the result in GitHub Actions. The test follows the [README walkthrough](README.md#try-the-demo). [Switch controls and screen readers](REVIEW.md#keyboard-and-switch-review) still need hands-on review.

Use a private fork or local checkout for experiments. Use synthetic data only. Before publishing a branch, summary, test or patch, have a human reviewer clear the exact material. See the [sharing rules](README.md#handoff-to-teams-with-trusted-access). Include expected behavior, the observed failure or improvement, a regression test and the limits of the result. Use the [review template](.github/PULL_REQUEST_TEMPLATE.md). Mark independent human review as pending until it has happened.
