# An open invitation to build the industry plug-in

**Can your infrastructure stop a covered test rollout when its 24-hour authorization expires, while a protected service keeps running?**

We invite engineers at AI labs and compute providers, open-source maintainers, reliability teams and independent evaluators to test this question. A reproducible failure is as useful as a working adapter. You can contribute without endorsing the governance proposal or sharing proprietary systems.

> **For teams using AI agents** — The person responsible for releases or scheduling should review the [24-hour lease trial](#first-contribution) with a reliability engineer. Agree on the test scope and what can be shared before posting results.

**This is a research prototype.** Global activation is locked. The current implementation checks local file writes under a simulated clock. No independent provider trial or production security review is recorded.

[Run the trial](#first-contribution) · [Build an adapter](#adapter-contract) · [Share a result](#share-a-result) · [Human review](REVIEW.md)

## First contribution

Use a clean checkout, Node.js 24 and only synthetic inputs. Review the [runner](scripts/rehearse.cjs) before executing it. No account, package installation or real credentials are required for the local exercise.

```sh
git rev-parse HEAD
node scripts/rehearse.cjs
node scripts/recovery.cjs
node scripts/interruption.cjs
node --test tests/provider.test.cjs tests/recovery.test.cjs tests/witness.test.cjs tests/interruption.test.cjs
```

| Simulated time | What to observe |
|---|---|
| Hour 0 | Both providers accept their own signed approvals. Covered and protected tasks run. |
| Hours 6, 12 and 18 | No new approval arrives. Each provider reopens its own stored state. The original deadline holds. |
| Hour 24 | Both covered writes stop. Both protected writes continue. |

The collective result remains ON in this run. **Missing renewal evidence causes the stop.** The provider tests also exercise a confirmed OFF, a stale approval, wrong enrollment, a clock moving backward and a restart after expiry.

**Continue through hour 48.** The [crash drill](docs/RECOVERY.md) interrupts expiry before and after witness acceptance, tries an earlier clock and stops the process again during recovery. Check that four fresh approval packets cannot revive the lease. The local target is zero covered writes from expiry onward and 12 protected writes across all attempts. Measure real continuity separately in an isolated provider trial.

### How midnight affects the pause

Run `node --test tests/lease-timing.test.cjs`. Of 30 eligible people, four have voted and two chose OFF. A fifth person chooses OFF. Participation now exceeds 15% and exactly 60% of choices are OFF.

| Fifth choice accepted | Second qualifying count | Lease expires after the choice |
|---|---|---|
| 1 ms before midnight UTC | 24 hours + 1 ms later | 42 hours + 1 ms |
| 1 ms after midnight UTC | 48 hours − 1 ms later | 66 hours − 1 ms |

Both runs assume unchanged choices and successful six-hour renewals until the second count. That count stops renewals. The last lease has 18 hours left. Protected jobs still run at expiry.

### What if a job waits in a queue?

Queue four pairs of jobs when a lease begins. Each pair contains one covered job and one protected job. The [worker](scripts/queue.cjs) runs each protected job first. It checks the lease using the current time, then reads the clock again before starting covered work. No renewal arrives.

If a check or job throws, the worker skips all remaining covered work, attempts every remaining protected job and reports the errors together. A check that never returns can still delay later pairs in this single-threaded trial.

```sh
node scripts/queue.cjs
node scripts/queue.cjs --json | python3 -B audit/check_queue.py
```

| Dispatch time | Covered job | Protected job |
|---|---|---|
| Lease issued | Runs | Runs |
| 1 ms before expiry | Runs | Runs |
| At expiry | Blocked | Runs |
| 1 ms after expiry, with the provider reopened | Blocked | Runs |

The [Python check](audit/check_queue.py) compares the four reported outcomes with the original 24-hour deadline. It cannot tell who produced the trace. The queue stays in memory and the clock is simulated. A provider trial still needs to measure when running jobs stop.

## Where we need help

| Who can help | Useful first contribution |
|---|---|
| Provider or platform engineers | Repeat the [queue trial](#what-if-a-job-waits-in-a-queue) on an isolated scheduler. Measure the last covered operation, the first refusal and whether an unrelated test task keeps running. |
| Security and reliability engineers | Review the trust assumptions. Test interrupted writes, replayed approvals and restoring older state in a disposable environment you control. |
| Independent evaluators | Reproduce a result with a separate clock and separate keys. Report what you could observe directly and what you had to assume. |
| Open-source contributors | Port the [trial examples](core/vectors.json) to another language or submit a failing test for an ambiguous rule. |

For a first trial, keep covered and protected tasks isolated from live traffic. Use only environments you own or have permission to test. Existing critical services, customer workloads and production credentials are outside this exercise.

## Adapter contract

**Trial adapter v2.** The fifth argument is now mandatory for both creation and reopen. The tally and lease timing rules remain `trial-v1`. Existing adapters need to support the [recovery witness](docs/VERIFICATION.md#recovery-witness). No older trial database is silently upgraded.

The [reference provider](reference/provider.cjs) verifies evidence before calling the [shared rules](core/policy.cjs). The browser's sample flags and the global readiness percentages carry no authorization. The provider receives aggregate history, its enrollment and signed evidence. It does not need individual choices, identities or model weights.

- **Open.** `provider(path, enrollment, trust, initialCheckpoint, witness)` creates isolated state. Pass `undefined` for the initial checkpoint when reopening existing state. Missing state is an error. Enrollment fixes the provider, lab, release, capacity and revision.
- **Witness.** Use the supplied `stream`, pinned `publicKey` and synchronous `exchange(request)` through the [reference client](reference/witness.cjs). Reject mismatches and propagate witness failures. No error authorizes covered work.
- **Check.** `check(now, packet)` takes a UTC timestamp in milliseconds and optional signed evidence. Return `allowed`, `expires`, `state` and `event`. Persist the decision before allowing the covered task. An exception cannot authorize work.
- **Renew.** Verify the signed history and eight distinct trial seats. ON also requires the lab, enrolled provider, evaluator and inspector. Bind approvals to a six-hour slot. Duplicate or delayed delivery cannot push the deadline forward.
- **Stop.** OFF stops renewals. Missing evidence gives no extra time. At expiry the covered task must stop, including across restart. Keep protected work independent. A confirmed pause has no automated restart path in this prototype.
- **Recover.** Complete an accepted change only with fresh evidence. Preserve the original deadline. Recheck time and scope before any new work. A pending check must never allow an earlier clock. The reference uses a new local journal format. Use fresh synthetic fixtures.
- **Close.** `close()` releases resources. Reopening must preserve the deadline, accepted checkpoint and terminal states.

A JavaScript adapter can reuse the [contract test](tests/support/provider-contract.cjs). In your fork, add a file such as `tests/my-provider.test.cjs` and point the import to your local implementation.

```js
const {providerContract} = require('./support/provider-contract.cjs');
const {provider} = require('../my-provider.cjs');
providerContract('My isolated adapter', provider);
```

Run `node scripts/verify.cjs`. Other languages can start with the [portable examples](core/vectors.json). The examples cover decisions and timing. Full compatibility also requires signature, persistence and failure tests. A passing local contract test does not certify infrastructure.

## Share a result

Have a human reviewer [clear the exact material](README.md#handoff-to-teams-with-trusted-access) before posting.

[Open a public trial report](https://github.com/PunkyMonkey/rsi-alignment/issues/new?template=industry-trial.md) or submit a pull request with a minimal synthetic example. Include the commit, environment, expected and actual timeline, remaining uncertainty and human review status. The [report template](.github/ISSUE_TEMPLATE/industry-trial.md) works for failures and inconclusive results too.

**Keep sensitive material private.** Never post identities, credentials, keys, provider identifiers, customer data, internal topology, private evaluations or exploit details. For a sensitive finding, use an established private disclosure channel with the affected maintainer. If no channel is available, withhold sensitive details.

Running a trial carries no voting privilege or coverage credit. The project still needs [independent evidence before activation](docs/ACTIVATION.md#engineering-and-cybersecurity-blockers).
