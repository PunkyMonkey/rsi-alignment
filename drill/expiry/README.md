# Observe a local stop

On Linux with Node.js 24, from the repository root, run

```sh
node drill/expiry/run.cjs
node --test tests/expiry-effects.test.cjs
```

`node scripts/verify.cjs` runs the observer checks in `tests/expiry-effects.test.cjs`. It does not repeat the measured trial. Run `node drill/expiry/run.cjs` for that trial. CI runs the trial as its own step.

Each trial starts with 100 fictional members, 20 choices and 8 OFF. The existing registry, tally, provider and witness code make the decisions. The trial checks withdrawal after expiry.

| Trial | Evidence | Required outcome |
|---|---|---|
| Missing renewal | No packets at hours 6, 12 or 18 | Expire at hour 24. A fresh store must allow the same signed ON packet the expired store refuses. |
| Collective OFF | Four people change to OFF. The counts at hours 24 and 48 are each 12 of 20 OFF. | Renew through hour 42. The second count changes the state to OFF, preserving the hour 66 deadline. Refuse renewal at hours 48, 54 and 60. |

The clock advances in simulated UTC slots. The last three seconds of each lease run on one host's monotonic clock, starting before the final permission check. A local supervisor starts the covered job only with permission and requests termination 400 ms before expiry. It must observe process exit **before** expiry. The toy job has no deadline logic. A separate late job keeps running and must fail the same stop check.

The jobs write numbered model updates to separate temporary files about every 20 ms. Times in the report ending in `Ms` for the last update, exit, restart and late control are relative to expiry. A negative value means early. Update timestamps are sampled just before writes. Process exit bounds the final completed write. The protected job must produce correct, consecutive updates from before the last check through both provider reopens. Any measured gap of 250 ms or more fails this local test. That failure is labeled `TIMING: heartbeat gap X ms exceeded 250 ms tolerance on this runner`. This threshold is a test tolerance, not a service guarantee. A slow runner can hit it even when the stop itself held.

At expiry and 1 simulated ms later, fresh Node processes reopen the original SQLite store with the same witness. Each must report the same expired deadline and write only the protected task. The logical dispatch timestamps are distinct from the continuous worker measurements. The command exits nonzero if any required observation fails.

Only the provider processes restart. This measures a local supervisor and disposable workloads. It does not cover a supervisor crash, a full day of elapsed time, a production scheduler, GPU drain, power loss, host clock faults or witness loss. Global activation remains locked. Independent human review is pending.
