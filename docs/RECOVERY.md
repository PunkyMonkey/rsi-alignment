# Crash recovery

Run with Node.js 24 from the repository root. The drills create disposable local databases, simulate time and use fictitious members. [Human review](../REVIEW.md#recovery-handoff) is pending.

## Midnight withdrawals

Run `node scripts/midnight.cjs`. A separate service called the witness records each accepted registry version. A phone can lose its connection on either side of that event. The count uses the latest accepted choice at midnight UTC.

| What happened | What counts | What the holder can do |
|---|---|---|
| The witness still confirms the previous version | The previous choice still counts if eligible. Other people can edit, enroll and withdraw. | Check for `pending` and retry with a valid signature. |
| The witness accepted the withdrawal but the reply was lost | The registry finishes the accepted change before counting. The member stays eligible and contributes no choice. | Check for `accepted`. A duplicate cannot withdraw twice. |
| A retry succeeds after midnight | The next cutoff includes the change. Earlier totals stay fixed. | Check the starting revision of the withdrawal. |
| No current version can be verified | The affected operation stops. A timeout is never evidence of acceptance or rejection. | Preserve the evidence and escalate. |

The [drill](../scripts/midnight.cjs) runs each case with and without a crash. It compares the full aggregate history, linked fingerprints and pause decision. Other members withdraw just before and just after midnight.

| Case | Eligible | OFF at midnight | OFF at next cutoff |
|---|---:|---:|---:|
| Pending at midnight, accepted later | 100 | 11 of 19 | 9 of 17 |
| Accepted before midnight, reply lost | 100 | 10 of 18 | 9 of 17 |

[Boundary tests](../tests/midnight.test.cjs) also start with 3 OFF out of 5 active choices and 10 eligible people. A pending withdrawal leaves a second qualifying count at 60%. An accepted OFF withdrawal gives 2 of 4 and breaks the streak. The [voting rules](../core/policy.cjs) are unchanged.

### Checking a withdrawal

The [registry](../reference/registry.cjs) accepts `withdrawalStatus(fields, proof, now)`. The holder signs `[tag, startingRevision, from, until]` for the purpose `withdrawal-status`. The window lasts at most 60 seconds. An edit signature cannot authorize this query.

The result describes that revision only. `pending` means the registry has an unresolved withdrawal. `accepted` means the current revision reflects that withdrawal. `unknown` means neither can be established, for example after a later edit. Invalid credentials, signatures or evidence raise errors. A request may be replayable within its window. The response is local and unsigned. The phone demo is separate.

## How recovery works

1. **Prepare.** The [client](../reference/database.cjs) validates a change and saves one local [SQLite patch](../reference/redo.cjs). The [witness](../reference/witness.cjs) receives a fingerprint. It accepts only a successor to its current version.
2. **Check.** After an interruption, require a fresh signed confirmation. A confirmed patch is applied once. Verify the resulting fingerprint before committing the database and checkpoint together.
3. **Isolate.** If the witness confirms the previous version, the next write records the unaccepted holder edit in a private table. The hold and the original compete for the same witness generation. A delayed original cannot win after the hold. If the original wins first, recovery applies it.
4. **Resume.** Keep the original journal until the local commit. If the hold itself was interrupted, reconstruct the same record and verify its fingerprint with the witness. Recheck the current state before handling another operation.

The hold applies to one holder and starting revision. A conflicting ON or OFF cannot overwrite it. A valid withdrawal can supersede either pending choice. A matching signed retry resolves the hold. No held patch enters the tally. Issuer revocations use a separate check and can still stop the registry when eligibility is uncertain.

## Experiment log

| Command | What to check |
|---|---|
| `node scripts/recovery.cjs` | Restoring old client files together cannot bring back withdrawn choices or expired leases while the witness stays current. |
| `node scripts/interruption.cjs` | Stop a process before acceptance, after acceptance and during repair. Both cutoffs exclude the accepted withdrawal. Two retries return the same revision. |
| `node scripts/midnight.cjs` | Compare both cutoff outcomes with uninterrupted controls. |
| `node --test tests/midnight.test.cjs` | Interrupt the hold itself. Test two pending members, delayed delivery, status permissions, revocation, expiry, tampering and the pause threshold. |

In the [48-hour provider drill](../scripts/interruption.cjs), covered writes run at hours 0, 6, 12 and 18. At hour 24 the test interrupts expiry and tries a clock one millisecond earlier. The deadline survives a second crash. Fresh packets at hours 30, 36, 42 and 48 cannot restart the lease. All 12 protected writes run first on their respective attempts. Continuity between checks remains untested.

## Storage and limits

The registry now requires `held_edits` and `key_revocations` tables. Use new synthetic fixtures. There is no automatic migration. Key revocations are stored with the registry pair. A registry loads them only after the witness confirms that pair. Until that list is loaded, role checks refuse. A list passed to `trust()` or `remember()` must come from a witness-checked load. A list is checked against the registry pair it came from, so callers must load from the registry path and witness that belong to the same roster. A provider check can load the same witnessed list without the registry storage key. Revocations recorded after a provider loads its list take effect when it reloads. A backup taken before a recorded key revocation does not match the current witness. If saving a key revocation fails, the key stays refused in that process, but the revocation is not durable and must be retried.

A revoked key cannot authorize a later check, including a credential or other statement it signed earlier. `revokedAt` is stored with each key revocation and is not used to decide which earlier signatures remain valid. That rule is a placeholder pending the governance decision in [#21](https://github.com/PunkyMonkey/rsi-alignment/issues/21). The one-slot journal allows a 1 MiB patch. Held records retain sealed bytes, keyed identifiers and recovery metadata even after resolution. There is no approved retention period. Full scans and accumulated evidence limit scale.

One operator controls the host, test clock, keys and witness. The tests cover process exits. They cannot establish behavior after power loss, rollback of all storage, destruction of the journal before acceptance, clock disputes or operator compromise.

[SQLite sessions](https://www.sqlite.org/sessionintro.html) · [Node SQLite API](https://nodejs.org/api/sqlite.html) · [Provider contract](../INDUSTRY.md#adapter-contract)
