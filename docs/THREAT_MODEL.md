# Threat Model (Prototype Scope)

> **Global activation is locked.** This repository is an offline synthetic prototype. It is not deployable, holds no real identities or personal data, and controls no real AI rollouts. Independent human review is pending.

This document summarizes what the local protocol layer protects today, what the single-host prototype assumes, and what remains outside prototype scope. It stays high-level by design; report sensitive findings privately via [SECURITY.md](../SECURITY.md).

## 1. What the prototype enforces and tests

| Boundary | Enforcement in code | Verified by |
|---|---|---|
| **Signed actions & roles** | Ed25519 signatures bound to domain, purpose, and tuple shape (`reference/proofs.cjs`). Mandates are checked at the daily cutoff (`reference/registry.cjs`). | `tests/registry.test.cjs`, `tests/registry-cutoff.test.cjs` |
| **Revoked keys across restart** | Key revocations persist in the witnessed database pair and must load through a witness-confirmed read before role checks succeed (`reference/revocation-list.cjs`). | `tests/key-revocation.test.cjs` |
| **Crash & stale-backup defense** | Local state commits with a digest-only witness (`reference/database.cjs`, `reference/witness.cjs`). Stale backups and rolled-back stores are refused against a current witness. | `scripts/recovery.cjs`, `scripts/interruption.cjs`, `scripts/midnight.cjs` |
| **Aggregate tally checks** | Daily totals are compared across SQL aggregates, a full row scan (`reference/registry.cjs`), and an independent Python recount (`audit/recount.py`). | `tests/public-totals.test.cjs`, `audit/test_recount.py` |
| **Fail-closed lease expiry** | Missing, invalid, or `OFF` renewal packets never add lease time. Two independent provider implementations check 6-hour slots against the original 24-hour expiry (`reference/provider.cjs`, `review/claude/adapter/provider.cjs`). | `tests/provider.test.cjs`, `tests/independent-adapter.test.cjs`, `scripts/queue.cjs` |
| **Activation lock** | Global activation stays locked in code, docs, drills, and the offline demo (`demo/index.html`). | `tests/activation-lock.test.cjs` |

## 2. Trusted parties and assumptions (prototype only)

Everything below is **assumed, not enforced**, in the local synthetic prototype:

- **Single host and operator:** One machine holds the registry database, storage encryption key (`reference/private-state.cjs`), witness key, role roster, and provider state. A local operator who controls both the files and witness configuration is explicitly out of scope here (see [docs/RECOVERY.md](RECOVERY.md)).
- **Caller-supplied clock:** Time is passed into registry and provider calls and checked only for monotonicity. A stalled clock can keep an unexpired lease alive until external time is introduced.
- **Synthetic identities:** `reference/proofs.cjs` checks synthetic key uniqueness within one roster. It does not prevent one person from enrolling across multiple issuers or prove real-world personhood.
- **Offline demo isolation:** `demo/index.html` stores fictional choices in browser storage only, makes no network calls, and is not connected to the test registry.

## 3. Known operational limits and single-party stop conditions

Fail-closed defaults protect against unauthorized continuation, but in the current prototype they also create **liveness cliffs** and **single-party veto points**:

- **No pause restart:** Once two consecutive qualifying `OFF` days occur, `core/policy.cjs` latches `OFF` permanently; pause duration and restart rules are not built yet (see [docs/ARCHITECTURE_SPEC.md](ARCHITECTURE_SPEC.md)).
- **Late or missed counts halt progress:** A daily count missed for a full day halts new registry actions; a count delayed past lease expiry leaves an existing provider store expired until reset.
- **Single-day issuer-cap cascade:** One historical day exceeding the 20% issuer share blocks all subsequent days in tally verification.
- **Single-party stop power:** Because one operator controls the witness, lone evaluator, and storage keys in the prototype, any of those roles (or a revoked/ended issuer mandate at cutoff) can stop renewals alone.
- **Operator choice visibility & coercion:** The registry host holds the single AES-256-GCM storage key (`reference/private-state.cjs`) and can decrypt choices and observe metadata (`tag`, issuer, revision, timing). The phone UI offers no coercion resistance.

## 4. Required before any real-world pilot or deployment

1. **Separated operators & transparency witnesses:** Replace the single-file witness with independent multi-operator cosigning over authenticated transport.
2. **Independent attested time:** Bind lease renewals and witness checkpoints to external time sources and monotonic clock-drift checks.
3. **Privacy-preserving identity & tallying:** Independent cryptographic design for cross-issuer uniqueness, hardware key custody/rotation, and tallies no single operator can decrypt.
4. **Externally observed infrastructure enforcement:** Reproducible stop drills on real schedulers with independent external observers confirming covered work exits before expiry while protected services continue (see [INDUSTRY.md](../INDUSTRY.md)).
5. **Independent human & governance clearance:** Independent security, accessibility (real assistive technology), measurement, legal, and governance resolution of open questions in [docs/OPEN_QUESTIONS_FOR_SOCIETY.md](OPEN_QUESTIONS_FOR_SOCIETY.md) and [REVIEW.md](../REVIEW.md).
