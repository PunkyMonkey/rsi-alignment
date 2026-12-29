# Verification and lease decisions

[Overview](../README.md#system-overview) · [Architecture](ARCHITECTURE_SPEC.md) · [Activation tests](ACTIVATION.md) · [Tests](../tests/protocol.test.cjs)

**Scope.** The offline demo uses fictional inputs. It has no live identity service, signature verifier, shared registry or provider connection. Anyone can modify browser data. A local setting cannot authorize a deployment.

## Local reference implementation

**For human review.** The [rehearsal](../scripts/rehearse.cjs) and the browser are separate exercises. The rehearsal uses real signatures on synthetic data and stores state in temporary SQLite files. The browser only illustrates the interaction. Neither accepts live credentials. Follow the [review guide](../REVIEW.md) to reproduce the checks.

| Step | Code and behavior | What the exercise assumes |
|---|---|---|
| Enroll | [Registry](../reference/registry.cjs) checks issuer and holder signatures, one tag and one holder key. Early verification renewal retains the choice. Lapse or revocation excludes it. | The six issuer keys use consistent artificial tags. A key alone says nothing about a person's uniqueness. |
| Change | An edit signs the tag, expected revision, action and a window of at most 60 seconds. SQLite serializes writers before they read the revision. A retry of the last accepted edit within its window returns the same revision. | Writers share a trusted database and service clock. Lost devices, account recovery and replicated storage are open. |
| Store | [Private state](../reference/private-state.cjs) protects the choice and retry digest with AES-256-GCM. A fresh 12-byte random IV accompanies each write. Authentication binds each value to the member, credential state and revision. | One trial holds the storage key in memory. The editor workers receive it on standard input. Provider workers receive no storage key. Tags, public keys and revisions are visible. |
| Close | The next UTC cutoff must close before new edits. The SQL count and a row scan must agree. [Tally checks](../reference/tally.cjs) require consecutive daily totals, a supplied checkpoint and at most 20% of eligible credentials per issuer. | The same process controls both counts. It cannot repair a skipped day, prove honest inputs or detect every rollback. |
| Authorize | [Proof checks](../reference/proofs.cjs) verify Ed25519 signatures over ordered fields including the trial domain, purpose and signer. A provider recomputes the result from the aggregate history. | One test harness owns the keys. The public roster and initial aggregate checkpoint are supplied by the harness. Key revocations are local to a trust instance. |
| Enforce | The [trial provider](../reference/provider.cjs) persists the approved scope, checkpoint, last clock reading, expiry and OFF state. Every check occurs in a fresh process in the rehearsal. | The clock is synthetic. A hostile host could bypass the file task, replace its database or misreport time. |

### Trial authorization

The [provider handoff](../INDUSTRY.md#adapter-contract) describes the interface. An implementation can use the [shared policy](../core/policy.cjs) directly or compare its behavior to the [portable examples](../core/vectors.json). The [reusable provider test](../tests/support/provider-contract.cjs) checks signed decisions, a reopened store and deadline enforcement.

The signed fields bind a specific provider, lab, release, capacity, revision, six-hour slot, day, aggregate history and ON or OFF result. Eight distinct seats on a fixed 12-seat roster must agree. ON also requires separate lab, provider, evaluator and auditor signatures. Trial packets never represent global activation.

A new trial starts without permission. An accepted ON window ends 24 hours after its slot began. Replaying it cannot move this deadline. OFF prevents new renewals even if a lab withholds its signature. Missing or invalid packets leave an existing deadline unchanged. Expiry and observed clock rollback are terminal for the trial. The reference implementation has no restart or administrative override.

### Inventory evidence

[Coverage checks](../reference/coverage.cjs) verify the same daily inventory under two distinct auditor keys. The example counts whole capacity units, excludes stale inspections after 30 days and uses independently supplied upper bounds for both denominators. It rejects repeated IDs and missing predeclared groups. Completion estimates are supplied in hundredths of a percentage point. The [coverage tests](../tests/coverage.test.cjs) feed 180 verified example reports into the browser's decision function. Even ideal inputs reach review only.

### Cross-checking published totals

Run `node scripts/rehearse.cjs --json` to print the two aggregate records. The Node test compares them to [the fixed example](../audit/example.json). The [Python checker](../audit/recount.py) independently replays the example with `python3 -B audit/recount.py --example`.

For a different synthetic history use `python3 -B audit/recount.py FILE --day DAY --tip TIP`. DAY is the expected final UTC day number since the Unix epoch. TIP is the SHA-256 fingerprint of the last record. Obtain both from a separate trusted checkpoint. Copying the tip from an untrusted file cannot establish authenticity.

Each daily fingerprint covers the compact JSON array `["daily-v1", day, eligible, cast, off, largest, previous]` encoded as ASCII without spaces. The first previous value is 64 zeroes. Largest means the largest number of eligible credentials from one issuer. Python checks field names, integer bounds, duplicate fields, day order, the full chain and the supplied final checkpoint. It recalculates the decision with exact fractions. It has no private registrations, keys, individual choices or authority to grant a lease.

### Recovery witness

A registry or provider used to compare its database with a second file. A matching pair could still be old. The [recovery drill](../scripts/recovery.cjs) restores both client files while preserving a separate record of the last accepted version.

1. **Provision.** The trial harness assigns each registry and provider a distinct stream, witness store and signing key outside its backup directory. The client pins the public key and stream. Missing state cannot initialize a replacement for an existing stream.
2. **Check.** [Storage](../reference/database.cjs) compares the local fingerprint with its attached SQLite checkpoint. The [witness](../reference/witness.cjs) checks the generation and fingerprint against its own record. A fresh challenge binds each signed reply to this stream, operation, old state and proposed next state.
3. **Advance.** Writers hold the local transaction while proposing the next fingerprint. The witness accepts only the current predecessor and increments its generation even when the fingerprint repeats. It commits before signing. The client verifies that reply, commits both local files and only then returns success.
4. **Stop on disagreement.** A missing, substituted or stale witness blocks the operation. A failed check is no permission for covered work. A protected test task has a separate path. A witness never supplies a vote, adds lease time or unlocks global activation.

| Interruption | Behavior in this trial |
|---|---|
| Before the witness advances | The local transaction rolls back. A still-valid request can be retried against matching state. |
| After the witness commits but before the client commits | The client may lag. No success is reported. Further operations fail until the discrepancy is resolved. |
| After a successful withdrawal, then both client files are restored | The current witness rejects the older pair. Recovery in the drill uses a retained matching pair. |
| The witness and the client both return to the same older snapshot | There is no outside evidence in this prototype to detect that rollback. |

The public aggregate checkpoint used by Python and the private recovery witness serve different purposes. The latter sees opaque fingerprints, a stream identifier and update activity. It receives no individual choices or holder keys. Its signature establishes which trial key answered a challenge. It cannot establish that the operator retained the latest state.

### Storage and trust limits

This is an experimental local interface change. The registry and provider require a witness configuration as the fifth argument, including on reopen. Older trial files lack the binding. Use a new synthetic fixture for a new experiment. There is no migration or automatic recovery path for old state.

The fixture uses separate temporary directories on one host. Its disposable witness signing keys are stored in the witness databases. The recovery drill uses child processes. Other tests can call the same handler directly. The host can access both sides. There is no authenticated remote client transport, independent administration, trusted clock, secure key custody or verified disaster recovery. The full scans and synchronous checks are for small trials. See the [review decision](../REVIEW.md#recovery-handoff).

The registry can decrypt individual choices and stores stable synthetic identifiers. Public totals can reveal changes in small groups. Keep all data synthetic.

## Human verification

A person chooses once. Routine counts run in the background, without repeated taps or a daily proof from their phone. The system must distinguish a real person, a current authorization and an explicit choice.

| Event | Proposed live behavior | Offline example |
|---|---|---|
| Activation | Require independently audited industry coverage and worldwide access to verification. | Global activation stays locked. The preference sandbox separately assumes activation to illustrate future counts. |
| Verify | Establish one entitlement across issuers, devices and recovery routes. Leave the preference unset. | Test a fictional credential. No identity input. |
| Choose or change | Accept an explicit ON or OFF instruction bound to the latest revision. Replace the old choice. | A single setting holds at most one choice. |
| Withdraw | Cancel the instruction immediately on acceptance. Acknowledge the change without publishing the choice. | Clear the choice, keep verification and leave alerts alone. |
| Revalidate | Ask periodically or when circumstances require it. A current choice can continue through early revalidation. | The sample verification lasts 90 days. A switch change never extends it. |
| Lapse or revocation | Exclude the entitlement until the person verifies and explicitly chooses again. | Simulate a lapse under **Human verification**. A failed sample check cannot overwrite an existing preference. |
| Count | At the cutoff, include each eligible person's latest valid choice once. | Preview two upcoming UTC daily counts. No background network activity. |

### Accepting changes

1. Independently check the issuer, uniqueness, holder presence, signature, credential status and validity window. Bind each fresh challenge to the purpose, action and expected revision. The demo uses sample check results. A live verifier must establish them independently.
2. Accept at most one update against the current revision. Commit the new revision and choice together. A withdrawal leaves a newer revision with no choice, so a delayed edit cannot restore the old one. A retry after a lost acknowledgment must return the prior result or request a refresh.
3. Show **pending** until the service confirms a change. If the device is offline, make it clear the last accepted instruction could still count. Offer accessible withdrawal and recovery routes independent of the lost device or its platform.
4. Order accepted changes and count closures consistently. A change accepted before a cutoff applies to that count. A later change applies to the next one. Never edit a published result retroactively.

The live design needs a way to replace a preference without publishing a stable identifier or a person's history. Keep identity checks separate from preference data. Never publish names, identity numbers, faces, biometrics, network histories, raw proofs or individual choices. The same standing instruction cannot be reused for governance amendments, elections or a different scope of rollout.

### Failure and recovery

- Reject a malformed or unverified edit without changing the last accepted record. Independent evidence of revocation or a lapsed verification separately makes the old instruction ineligible. If eligibility is uncertain, do not assume the choice is valid.
- Never infer consent from silence, device habits, alert settings or a replacement credential. Provide a private explanation and an accessible route to retry or appeal.
- When auditors cannot establish a trustworthy tally, mark it unavailable. Do not treat missing data as ON or OFF or silently reduce the eligible pool. Missing authorization cannot renew a lease.

### Local storage in the demo

The example keeps a revision, verification start and end times, and the current choice in browser storage. Alert preview uses its own setting. No proof, per-person identifier or choice history is saved. These are fictional settings, visible to anyone using the same browser profile. **Clear demo settings** removes both entries.

If storage is blocked, the page shows a warning and uses memory for this tab. A previous saved setting may return if the browser blocks an edit. The demo refreshes on storage changes and checks revisions before editing. It cannot guarantee atomic updates between devices or tabs. Live service requirements remain [open](OPEN_QUESTIONS_FOR_SOCIETY.md#b7-how-can-a-person-withdraw-privately-across-every-device).

### Example tally

The example starts with an existing collective ON signal. Assume 100 eligible people, of whom 11 others prefer OFF and 8 prefer ON. A person who withdraws remains eligible. Only their contribution changes.

| Current preference | OFF | ON | Participation | OFF share |
|---|---:|---:|---:|---:|
| ON | 11 | 9 | 20% | 55% |
| OFF | 12 | 8 | 20% | 60% |
| Withdrawn or unset | 11 | 8 | 19% | 57.9% |

The same OFF choice can meet the threshold at both daily cutoffs. Withdrawing between them leaves the first result at 60% and the next at 57.9%, breaking the streak. The preview assumes unchanged preferences and checks verification expiry separately at each cutoff. No live count runs in the demo.

Only participation above 15% and at least 60% OFF at two consecutive daily counts stop renewals in this example. No personal preference goes to the industry plug-in. An existing pause follows separate [restart rules](ARCHITECTURE_SPEC.md#24-thresholds-and-rule-changes).

## Private industry plug-in

The release record describes a claim for publication. The smaller renewal request identifies the existing enrollment. The two have different purposes. An evaluator's positive verdict does not authorize a rollout by itself.

| Source | What it supplies | If the check fails |
|---|---|---|
| Enrollment registry | Release ID, provider ID, capacity category and record revision | Reject a missing, unexpected or mismatched field. |
| Lab and provider | Independent attestations covering the enrolled release and capacity | Withhold renewal if either is absent or invalid. |
| Evaluator and auditor | Current verdict, safety status and inspection result for that scope | Withhold renewal if a required check is missing, failed or on hold. |
| Lease authority | Audited activation, current collective result and validity interval | Withhold renewal on OFF, silence, stale evidence or uncertainty. |
| Provider | Independent local enforcement of the last valid expiry | Pause the covered rollout or return to the last cleared baseline. Preserve critical services and isolated safety work. |

### Example renewal request

```json
{
  "release": "CLR-2027-00419",
  "provider": "demo-cloud",
  "capacity": "frontier",
  "revision": "v1"
}
```

The four fields are an allowlist. Independent enrollment and evidence must agree with all four. A participant cannot supply its own authorization, verifier verdict or audit result in this request. The live design must bind each attestation to the exact release, provider, capacity, revision and applicable time window. The demo uses synthetic check results and never handles actual keys or signed documents.

### Clock and failure behavior

The simulator begins with 24 hours left on an existing lease. Every six hours it advances elapsed time, checks for expiry first and evaluates renewal only if time remains. Evidence is valid from its start up to, but excluding, its end. The example uses a six-hour evidence window. Missing evidence cannot add time.

| Simulated event | Remaining lease | Decision |
|---|---:|---|
| Start | 24 h | Existing authorization |
| T+6 h, valid ON | 24 h | Renew |
| T+12 h, required evidence missing | 18 h | Withhold |
| T+18 h, confirmed OFF | 12 h | Stop further renewals |
| T+24 h, new ON signal | 6 h | OFF still applies |
| T+30 h | 0 h | Pause covered rollout |

A fresh valid ON can resolve a missing signal **before** expiry. A confirmed OFF is different. Recovery requires the [restart conditions](ARCHITECTURE_SPEC.md#24-thresholds-and-rule-changes), which the demo does not implement. Reset creates a separate example. A time change, retry, rule expiry or administrative handover cannot extend an existing lease.

## Security boundaries

The browser supplies all roles from the same script. The rehearsal gives them separate keys controlled by one fixture. A live design needs independent checks at each boundary.

| Boundary | Failure to test | Required behavior |
|---|---|---|
| Identity issuer → preference service | A second credential or a recovered device claims a new entitlement. | Preserve one entitlement and provide a private appeal. Never recover a withdrawn choice. |
| Client → preference service | An old request arrives after a confirmed withdrawal. | Reject the stale revision. Give the person a private way to check the current state. |
| Counters → lease authority | Counters disagree or an audit expires. | Report uncertainty and withhold renewal. Preserve the last confirmed pause. |
| Lease authority → provider | An old authorization returns after a restart or an outage. | Enforce the stored expiry independently. Require fresh evidence for the enrolled scope. |
| Administration → operations | A temporary operator or an update tries to extend privileges. | Check mandates independently and stop the affected task when authority ends. |

In **Industry plug-in**, choose **Activation evidence unavailable**. After four six-hour steps with no renewal, the example pauses. Restoring evidence before expiry can allow renewal if every other check passes. A confirmed OFF still requires the restart procedure.

## Which decisions can the code actually make?

The [activation examples](ACTIVATION.md#proposed-ramp) check 180 ordered daily reports. Each has an integer day, an independent-audit flag, conservative coverage percentages for all frontier compute and the highest tier, and current access results. The access results include worldwide completion, the lowest group completion and confirmation that every group has a free route. The seed, pilot and jurisdiction checks are supplied separately. All inputs are fictional.

A missing current audit gives no coverage credit. One missing, duplicate or failing day stops the model from claiming the corresponding sustained milestone. Even a perfect example returns only a review status. It cannot set the authorization flags for the separate setting and lease simulations.

## Evidence required before a live pilot

Every deployment item in the [engineering and cybersecurity checklist](ACTIVATION.md#engineering-and-cybersecurity-blockers) is open. In particular, a local revision counter cannot resolve concurrent network requests, an example credential flag cannot prove uniqueness and a simulated countdown cannot enforce a stop.

| Area | Evidence to publish before considering activation |
|---|---|
| Uniqueness and access | Independently measured duplicate acceptance, wrongful rejection and recovery outcomes across issuers, regions, languages, devices and access needs. Include users without smartphones. |
| Privacy | A review of cross-period linkage, issuer and verifier collusion, metadata retention and deletion. Publish findings without voter data. |
| Tally integrity | Reproducible results under simultaneous edits, withdrawals, retries, failover, issuer outages, partial periods and disputed totals. Show that a delayed update cannot restore withdrawn consent. |
| Provider enforcement | Independent observations of expiry across process restarts, disconnected gateways, stale clocks, delayed messages and provider changes. Verify critical-service continuity. |
| Administrative sunset | Evidence that manual access ends at validated handover or expiry. Test a failed handover on December 31, 2045. A missing prerequisite must never create a lease. |

Thresholds for acceptable error rates and the implementation of cross-issuer uniqueness remain [open questions](OPEN_QUESTIONS_FOR_SOCIETY.md#b-proof-of-personhood). Before any live use, publish the acceptance thresholds in advance and commission independent reviews.

### Review references

- [NIST SP 800-63A-4](https://pages.nist.gov/800-63-4/sp800-63a.html) covers identity proofing, enrollment and redress.
- [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) covers authentication and replay resistance.
- [W3C Verifiable Credentials Data Model 2.0](https://www.w3.org/TR/vc-data-model-2.0/) describes credential roles and privacy risks, including correlation.
- [Node.js cryptography APIs](https://nodejs.org/docs/latest-v24.x/api/crypto.html), [SQLite transaction behavior](https://www.sqlite.org/lang_transaction.html) and [attached database constraints](https://sqlite.org/lang_attach.html) are implementation references for the local exercise.

These are review references. The project claims no certification or compliance.
