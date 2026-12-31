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

5. **A request that arrives late.** A request without a signed intent, such as a provider's check or a credential renewal, is not isolated. When it gets no reply, the next request replaces it. The replaced proposal is kept beside the journal until a newer version is committed, 32 at most. If the witness turns out to have accepted a replaced proposal, recovery completes it exactly like an accepted proposal in the journal. The request that replaced it is not lost: its clock still binds the next request, and if it was signed it is set aside as in step 3. [Details and limits](#a-request-that-arrives-late).

The hold applies to one holder and starting revision. A conflicting ON or OFF cannot overwrite it. A valid withdrawal can supersede either pending choice. A matching signed retry resolves the hold. No held patch enters the tally.

## Interrupted issuer revocation

An issuer's revocation that the witness never accepted is set aside in its own private table. The issuer's signature is kept with it.

- **Other members are not blocked.** They can withdraw or change their choice before and after midnight UTC.
- **The affected member** can withdraw. ON, OFF and renewal are refused with "pending revocation requires signed retry" until the request is resolved.
- **Same day.** The next accepted write on that UTC day checks every kept signature again, up to 32 in one write, and completes those revocations in the same witnessed step. One that cannot be verified at that moment is skipped and does not stop the others. If the affected member's own withdrawal came first, the kept request no longer matches and only the issuer can complete it.
- **At midnight.** If the request is still unresolved, the registry does not guess. It keeps the uncontested figures and the sealed exceptions privately, publishes nothing for that day and reports `ERR_CUTOFF_WITHHELD`. The kept figures are counted twice, by the same two counters as a published count. Every later day is withheld as well, because the public chain cannot skip a day. A later retry by the issuer is accepted. It does not release a past count.
- **Issuer eligibility.** The registry checks the issuer's mandate at the UTC cutoff, even if the close runs later. If the mandate had ended or the issuer key is revoked, it withholds the result and keeps the reason across a restart. Other members can still withdraw. The long-term rule remains open in [issue #21](https://github.com/PunkyMonkey/rsi-alignment/issues/21).
- **Leases.** Without a published count nothing renews. Each lease keeps its original deadline and stops there.
- **Missed days.** A cutoff that skips days records the range as missed, without counts. The range runs up to and including the day on which the cutoff finally ran, and no figures are kept for any day in it. The caller must state the exact number of whole days that went by: `closeDay(now, missed)`. A call that skips days without stating them is refused with `ERR_CUTOFF_GAP` and changes nothing. So a wrong clock reading alone cannot move the private clock. This only checks that the caller agrees with itself: a caller that takes both the time and the number of missed days from the same wrong clock is still accepted. The number should come from a person or a second source.

What this does not do:

- The daily-v1 history stops at a withheld or missed day. The separate [automatic reporting trial](DISPUTES.md) can publish later verified counts with an explicit gap. It cannot renew leases. [Issue #21](https://github.com/PunkyMonkey/rsi-alignment/issues/21) tracks the governance questions.
- A hold that nobody completes keeps that member from choosing or renewing. Only withdrawal works.
- A revocation that fails before the registry can store it leaves no record. The issuer receives an error and has to send it again.
- A late retry cannot prove eligibility at a past cutoff. The issuer signs a tag and serial, not a date.

## A request that arrives late

A sender can give up on a request that the network still delivers afterwards. Before this was handled, the witness could end up holding a version that the client could no longer rebuild, and the store stopped for good.

- **What is kept.** Each proposal that is replaced before the witness answered, up to the newest 32 for one version. They sit in their own table beside the journal. The table is created the first time a proposal has to be kept, never by opening a store.
- **What recovery does.** If the witness holds a version that only a kept proposal describes, that proposal is applied and checked against the witnessed fingerprint, like any accepted proposal. Nothing is decided locally. The witness decided.
- **Clock.** The newest interrupted request stays in the journal after that. A later request with an earlier clock is refused with "clock before interrupted check", as before.
- **Cleanup.** Completing a late proposal writes nothing to the journal. The next accepted write replaces the slot and removes what can no longer be accepted.

- **A signed request is never discarded.** The newest request may carry a member's or an issuer's signed intent, such as a withdrawal that came in after a renewal got no reply. When the late renewal overtakes it, recovery completes the renewal and then sets the signed request aside in the registry's private table, exactly like any interrupted signed request. The holder sees the withdrawal as pending and the same signed request completes it. A revocation is completed by the next accepted write on that day. A daily cutoff is simply tried again.

What this does not do:

- **Only the newest 32 are kept.** If an older one is accepted, the store stops, as before.
- **If the overtaken signed request cannot be set aside, the registry stops** with the reason, and both requests stay on disk. Example: the late renewal changed the very credential that an overtaken revocation names. A person has to decide that case.
- Two writers that take turns are covered by the cleanup rules and one journal-level test. Two writers that interleave inside one cleanup step were reasoned about, not run.
- A provider's own store has no signed requests. There the newest interrupted check only keeps its clock.

## Experiment log

| Command | What to check |
|---|---|
| `node scripts/recovery.cjs` | Restoring old client files together cannot bring back withdrawn choices or expired leases while the witness stays current. |
| `node scripts/interruption.cjs` | Stop a process before acceptance, after acceptance and during repair. Both cutoffs exclude the accepted withdrawal. Two retries return the same revision. |
| `node scripts/midnight.cjs` | Compare both cutoff outcomes with uninterrupted controls. |
| `node scripts/revocation.cjs` | Interrupt an issuer revocation before and after acceptance, around midnight. Each case is compared with an uninterrupted control. Expectations that wait for a human decision print OPEN. |
| `node --test tests/revocation-unit.test.cjs tests/cutoff-gap.test.cjs tests/revocation-retry.test.cjs` | Holds, signed retries, withheld days, missed ranges and a cutoff far in the future. Two held revocations completed by one write. |
| `node --test tests/late-delivery.test.cjs` | Deliver a request after its sender gave up: a provider check, a renewal, several in a row, a damaged record, a journal put back from an earlier moment, and a withdrawal, a revocation and a cutoff that the late request overtook. |
| `node --test tests/midnight.test.cjs` | Interrupt the hold itself. Test two pending members, delayed delivery, status permissions, revocation, expiry, tampering and the pause threshold. |

In the [48-hour provider drill](../scripts/interruption.cjs), covered writes run at hours 0, 6, 12 and 18. At hour 24 the test interrupts expiry and tries a clock one millisecond earlier. The deadline survives a second crash. Fresh packets at hours 30, 36, 42 and 48 cannot restart the lease. All 12 protected writes run first on their respective attempts. Continuity between checks remains untested.

## Storage and limits

The registry now requires `held_edits` and `key_revocations` tables. Use new synthetic fixtures. There is no automatic migration. Key revocations are stored with the registry pair. A registry loads them only after the witness confirms that pair. Until that list is loaded, role checks refuse. A list passed to `trust()` or `remember()` must come from a witness-checked load. The trust object is pinned to one registry identity, so callers must load from the registry path and witness that belong to that identity. A provider check can load the same witnessed list without the registry storage key. Revocations recorded after a provider loads its list take effect when it reloads. A backup taken before a recorded key revocation does not match the current witness. If saving a key revocation fails, the key stays refused in that process, but the revocation is not durable and must be retried.

A revoked key cannot authorize a later check, including a credential or other statement it signed earlier. `revokedAt` is stored with each key revocation and is not used to decide which earlier signatures remain valid. That rule is a placeholder pending the governance decision in [#21](https://github.com/PunkyMonkey/rsi-alignment/issues/21). The one-slot journal allows a 1 MiB patch. Held records retain sealed bytes, keyed identifiers and recovery metadata even after resolution. There is no approved retention period. Full scans and accumulated evidence limit scale.

The four tables for interrupted revocations are different: `held_revocations`, `revocation_proofs`, `withheld_days` and `missed_cutoffs` are created when an existing registry is opened and does not have them yet. This is written to the file as soon as the registry key has been checked, before the witness is asked. It does not change the registry's fingerprint, because an empty table of this kind is not part of it. A key-only read verifies any stored evidence without creating these tables. Open a copy if the original file must stay byte for byte as it was.

One operator controls the host, test clock, keys and witness. The tests cover process exits. They cannot establish behavior after power loss, rollback of all storage, destruction of the journal before acceptance, clock disputes or operator compromise.

[SQLite sessions](https://www.sqlite.org/sessionintro.html) · [Node SQLite API](https://nodejs.org/api/sqlite.html) · [Provider contract](../INDUSTRY.md#adapter-contract)
