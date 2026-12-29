# Verification and lease decisions

[Overview](../README.md#system-overview) · [Architecture](ARCHITECTURE_SPEC.md) · [Tests](../tests/protocol.test.cjs)

**Scope.** The offline demo checks decision rules using fictional inputs. It has no identity service, signature verifier, global vote store or connection to a compute provider. Anyone can modify the local examples. A browser result cannot authorize a real vote or deployment.

## Human verification

Three questions need separate evidence. Is the person real and unique across issuers? Do they control a valid credential now? Have they already voted in this period? Passing any one check leaves the others open.

| Stage | Required behavior in a live system | What the demo checks |
|---|---|---|
| Activation | Publish independent measurements of industry participation and worldwide access to free verification. Allow reading without verification. | Both conditions must pass. Only the sandbox simulates this. |
| Enrollment | Support independent issuers and an accessible in-person route. Resolve duplicates across issuers, replacements and recovery, with a way to appeal. | A sample issuer and uniqueness result stand in for enrollment. Unknown results fail. |
| Presentation | An independent verifier checks the issuer, credential status, holder presence, signature, purpose, period and a fresh challenge. | The example rejects the wrong purpose or period, failed checks, a stale challenge, an expired proof or an extra field. |
| Casting | Check validity again at submission. Atomically consume one challenge and one anonymous tag for the period, and count exactly one ballot. | The in-memory ballot box checks for duplicates and keeps aggregate counts. A page reload clears all state. |
| Counting | Audit the eligible pool, issuer concentration, counts and period boundaries before authorizing a result. Keep voter identity separate from ballot choice. | Each day adds one accepted ballot to 19 sample votes. Two qualifying days are required to switch from ON to OFF. |

A **period tag** is a one-use marker for one voter in one election period. Two credentials belonging to the same person must produce the same voting entitlement for that period. Different periods must remain unlinkable. The sample tag is an ordinary test string and offers no privacy guarantee.

The verifier and ballot service must never accept a voter's own assertion that a check passed. The demo's boolean fields represent outputs of trusted services that have yet to be built. A real deployment would also have to bind the proof to the intended election and submission without disclosing the vote to the identity issuer.

### What a failed check means

- A failed or unavailable check leaves the tally unchanged. Show a private explanation and an accessible route to retry or appeal. Reading alerts remains open.
- An accepted ballot followed by a lost response must survive a retry exactly once. A replacement credential must not reset an already spent entitlement.
- If auditors cannot establish the tally, publish that it is unavailable. Never substitute an assumed ON, a fabricated OFF or a smaller electorate.
- Limit retained data to what is needed for the election and audit. Never put names, identity numbers, faces, biometrics, network histories, ballot choices or raw proofs into public logs. Define retention and deletion before any pilot.

### Example tally

The example starts ON. Each period has 100 eligible people, 11 other OFF votes and 8 other ON votes. Choosing OFF makes 12 of 20, exactly 60%. Choosing ON makes 11 of 20, or 55%. Only two consecutive periods at or above 60% OFF with turnout strictly above 15% stop renewals. These numbers illustrate the proposal, and a public vote never directly controls a lease.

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

## Evidence required before a live pilot

| Area | Evidence to publish before considering activation |
|---|---|
| Uniqueness and access | Independently measured duplicate acceptance, wrongful rejection and recovery outcomes across issuers, regions, languages, devices and access needs. Include users without smartphones. |
| Privacy | A review of cross-period linkage, issuer and verifier collusion, metadata retention and deletion. Publish findings without voter data. |
| Tally integrity | Reproducible results under simultaneous submissions, retries, failover, unavailable issuers, partial periods and disputed totals. Demonstrate that a duplicate cannot change a count. |
| Provider enforcement | Independent observations of expiry across process restarts, disconnected gateways, stale clocks, delayed messages and provider changes. Verify critical-service continuity. |
| Administrative sunset | Evidence that manual access ends at validated handover or expiry. Test a failed handover on December 31, 2045. A missing prerequisite must never create a lease. |

Thresholds for acceptable error rates and the implementation of cross-issuer uniqueness remain [open questions](OPEN_QUESTIONS_FOR_SOCIETY.md#b-proof-of-personhood). Before any live use, publish the acceptance thresholds in advance and commission independent reviews.

### Review references

- [NIST SP 800-63A-4](https://pages.nist.gov/800-63-4/sp800-63a.html) covers identity proofing, enrollment and redress.
- [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) covers authentication and replay resistance.
- [W3C Verifiable Credentials Data Model 2.0](https://www.w3.org/TR/vc-data-model-2.0/) describes credential roles and privacy risks, including correlation.

These are review references. The project claims no certification or compliance.
