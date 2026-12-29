# Crash recovery experiment

**Scope** — A local trial of one interrupted write on an initialized client. All inputs, clocks and workloads are synthetic. One operator controls the keys and storage. [Human decision required](../REVIEW.md#recovery-handoff).

## Reproduce the experiment

Run with Node.js 24 from the repository root. Keep the output and commit ID. Never submit the temporary databases or keys.

```sh
git rev-parse HEAD
node scripts/interruption.cjs
node scripts/recovery.cjs
node --test tests/interruption.test.cjs tests/witness.test.cjs
```

The [48-hour drill](../scripts/interruption.cjs) simulates time and starts a new child process for each provider check. The registry and provider use separate fixtures. The [backup drill](../scripts/recovery.cjs) independently restores old client files. Tests run again in [GitHub Actions](../.github/workflows/review.yml).

| Checkpoint | Required observation |
|---|---|
| Withdrawal interrupted before witness acceptance | The registry holds reads and conflicting edits. A new valid signature for the same intent permits a retry. |
| Withdrawal accepted, then the client and its repair both crash | Two competing retries return revision 2. Both daily cutoffs show one eligible member, zero choices and zero OFF. |
| Hours 0, 6, 12 and 18 | Four covered writes under the original lease. No renewal. |
| Hour 24 | Interrupt expiry before acceptance. Rewind one millisecond. The provider refuses that time. Interrupt again after acceptance and during repair. |
| Hours 30, 36, 42 and 48 | Fresh approval packets cannot restart the expired lease. The original deadline stays fixed. |
| Entire provider run | All 12 protected file writes succeed, including the four interruption and clock checks. No covered write occurs from expiry onward. |

The protected write runs first on each invocation. This checks ordering and isolation at discrete instants. It cannot show uninterrupted operation of a real service between checks. The 48 hours describe a test duration only. Consent remains editable year-round and leases last 24 hours.

## Experiment log

| Experiment | Result and design decision |
|---|---|
| [Earlier backup test](https://github.com/PunkyMonkey/rsi-alignment/commit/fc4729b04c6bc8ce0aefcbfc8b563e49c69e6adf) | Restoring both client files resurrected one withdrawn OFF. Restoring the provider files and clock permitted expired work. A separately retained witness now detects those restores. |
| [Starting revision](https://github.com/PunkyMonkey/rsi-alignment/commit/3fd44e03aa7850a093818c4c04ae37400f6a61c4) | The witness knew the new fingerprint after a lost reply. The client had only the old data. Three tests expected a permanent stop. The revised tests check the recovered count, deadline and refusal directly. |
| Save the exact changed bytes | Re-running a signed edit can exceed its validity window or produce new encrypted bytes. A local SQLite patch preserves the accepted bytes. The witness receives only a commitment to the change. |
| Interrupt one step earlier | In the first prototype, the witness still confirmed the previous state. An earlier clock permitted work and the pending withdrawal missed the cutoff. A local time floor and signed retry requirement now hold these cases. |
| Interrupt the repair itself | A worker exits after SQLite applies the patch and before committing it. A new worker completes the same repair. A separate test exits after commit and before cleanup. |
| Lose or change the evidence | Missing data, changed patch bytes, a false signature and a newer witness version prevent stale results. A retry with a valid current witness can finish when the original evidence survives. |
| Let an unaccepted edit cross midnight | **Unresolved.** The registry blocks the count. A new edit also requires the previous day to close. There is no automatic rule to choose a winner or move a cutoff. |

## How one write recovers

The [client](../reference/database.cjs) validates its database and checkpoint under a write lock. It uses a separate [local journal](../reference/redo.cjs) for a single pending change. A [witness](../reference/witness.cjs) signs fresh challenges for a pinned key and stream.

1. **Prepare locally.** Validate the action under the normal rules. Commit the patch to the journal before asking the witness to advance. Bind the prior version, patch digest, retry restrictions, resulting state fingerprint, stream, key and generation into the proposed version.
2. **Accept once.** The witness advances only from its current version. That durable advance determines which state the client must preserve. The caller receives success only after the client commits its database and checkpoint. An interrupted caller can be uncertain whether acceptance occurred.
3. **Check on the next operation.** Recompute the local fingerprint and check the witness. If it confirms the predecessor, the patch has no authority. If the base check fails, only a fresh signed confirmation of the exact one-step successor permits repair. An outage or an error alone cannot authorize replay.
4. **Finish locally.** Apply the verified patch in a transaction, compare the full result with the expected fingerprint and commit the checkpoint with it. Clear only the matching journal entry. Lock and verify again before serving the new request. Repair never asks the witness to advance and never replays a workload.

For a pending edit or revocation, a keyed local digest identifies the same intended change. The original proof must still be valid or the caller must supply another valid signature for the same intent. A pending provider check sets a lower bound on the next time. These restrictions can prevent progress. They confer no authority.

## Trust and limits

- The main database, its checkpoint and the one-slot journal are client files. The journal holds up to 1 MiB of changes per operation. It contains sealed preference bytes and sensitive metadata. Protect it like the registry. Cleanup makes no guarantee of physical erasure.
- The local operator can access all files, time sources, code and witness keys. Losing all independent evidence or rolling everything back together can defeat freshness. Pre-acceptance holds rely on intact local storage. A crash before preparation leaves no record of the attempted action.
- This test covers process termination on a working host. Abrupt power loss, torn writes, storage exhaustion, authenticated transport, independent custody and malicious operators require separate trials. Initial provisioning and migration from older fixtures are outside recovery.
- Stopping one uncertain edit can prevent the entire registry from processing unrelated requests. Preserve the evidence and escalate. Never erase a pending record, fabricate an acceptance or reset the witness to make the files agree.

[Review decision](../REVIEW.md#recovery-handoff) · [Failure tests](../tests/interruption.test.cjs) · [Provider adapter](../INDUSTRY.md#adapter-contract) · [SQLite sessions](https://www.sqlite.org/sessionintro.html) · [Node SQLite API](https://nodejs.org/api/sqlite.html)
