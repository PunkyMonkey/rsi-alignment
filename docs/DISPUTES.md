# Automatic dispute reporting

A missing Tuesday must remain visible when Wednesday's count is published. Under the proposed trial rules, a missing count gives no one more time to run covered work.

## Eight rules for the trial

1. Use signed records from authorized record keepers.
2. Require three of four distinct record keepers to agree. The first three matching receipts decide. A later contradiction marks the day and does not undo a pause that was already recorded. Whether that rule should change is open for human reviewers in [issue #21](https://github.com/PunkyMonkey/rsi-alignment/issues/21).
3. Use the time the system accepted the change. A delayed request cannot change yesterday's eligibility.
4. Apply fixed rules automatically. Neither a person nor an AI selects the outcome of a case.
5. Wait up to 24 hours after the UTC cutoff. Then mark an unresolved day unverifiable and keep checking for evidence.
6. Require two independently implemented counts to match.
7. Publish an explicit gap and continue with later verified counts. A gap contributes no votes, never expresses consent and never joins two nonconsecutive days. If proof arrives later, append a linked correction and retain the original record.
8. Missing evidence cannot extend a lease, clear a pause or restart expired work. Later verified counts can still establish a pause.

## Example

Suppose Monday, Wednesday and Thursday each meet the existing participation, issuer and OFF thresholds. Tuesday cannot be verified. Monday and Wednesday are separate. Wednesday and Thursday are consecutive and establish a pause. The public report still shows Tuesday's gap.

Run `node scripts/disputes.cjs` with Node.js 24. The example uses 100 fictional members, 20 choices and six issuers. Monday, Wednesday and Thursday each have 12 OFF choices. The third signed record for Tuesday arrives after Thursday with 8 OFF choices. The correction points back to Tuesday's marker. Wednesday and Thursday still establish a pause.

## How the record works

The [reporting module](../reference/disputes.cjs) uses a separate database and witness stream. Provision it with the first UTC day and four trusted public keys. Reopen it with the same keys and witness. A keeper signs the stream, day and fingerprint of the ordered snapshot. A duplicate delivery counts once. A keeper who signs two different snapshots for the same cutoff creates a conflict.

A trial caller runs `advance(now, packets)` on each UTC cutoff and when evidence arrives. Times are milliseconds. One call can move the report forward by at most 366 days. The report clock only moves forward. A call with a time ahead of the true time can mark future days unverifiable, and later calls with the true time are refused until that time is reached. Callers must supply a trusted time. A private snapshot contains one row per credential in ascending tag order. Each row holds the member tag, issuer, start and end of validity, accepted cancellation time if any, and ordered pairs of acceptance time and choice. A null choice records a withdrawal. Changes at exactly midnight belong to the new day. A credential must still be valid at the cutoff.

A JavaScript scan and a separate SQLite query each select eligible members, find the last accepted choice and calculate all four totals. Both must agree. The database keeps signed commitments and agreed totals. The record keepers retain the original evidence. Public reports omit identities, signatures and individual choices.

- Until the next midnight an unresolved count stays pending. At that deadline the next call records the gap before processing late packets, including after downtime.
- A valid count after a gap is published on its own day. Later proof can fill a gap and establish a pause. A later contradiction on the same UTC day appends a `disputed` mark. A contradiction after that day has closed appends an `unverifiable` mark. Neither action overwrites an earlier entry or clears a pause.
- Each entry links to the previous publication and any earlier entry for that day. The witness protects the local record across restarts. The [tests](../tests/disputes.test.cjs) exercise interruptions, duplicate and conflicting evidence, a delayed correction and lease expiry.

## Limits and compatibility

This is an opt-in reporting experiment. The [existing provider](../reference/provider.cjs) still requires complete daily-v1 history. It cannot use this report to authorize work, even after a correction. Existing registry files and activation rules stay unchanged. To stop the experiment, stop feeding the separate report and retain its files for audit.

The drill simulates four keepers on one computer. It assumes truthful acceptance times, a complete snapshot from authorized issuers, a trusted clock and delivery of all available evidence. Both counters see the same input. There is no test yet for the JavaScript and SQLite counts disagreeing. One contradictory signer can keep a day unverifiable indefinitely. Independent operation, key rotation, evidence retention and distribution of public checkpoints remain untested. A missing historical receipt cannot be reconstructed from a new request.
