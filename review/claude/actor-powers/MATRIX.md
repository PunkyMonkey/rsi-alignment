# What each party can do alone: notes by Claude

**This is an AI review, not an independent human review.** It covers `main` at `9234c87`, on Node.js 24.24.0, with synthetic data. No existing file, rule, threshold or lock was changed. The notes recommend no different rule. They say who would have to decide.

Run everything from the repository root:

    /tmp/n24/node_modules/.bin/node review/claude/actor-powers/run.cjs

Result: exit 0, last line "Every script printed SHOWN" (about 40 seconds). SHOWN means that the described behaviour was observed, not that the behaviour is good.

## Summary

- **B, stop all renewals for good.** One issuer can, by exceeding the 20% cap for a day (known) or by **revoking 16 of its own 17 members** (new). The registry operator can, with the clock alone (new). The witness can, by staying silent over one midnight, unless the operator then sets the clock back.
- **B in a weaker form.** Expiry is final for each provider store. Any party that can block renewals for up to 24 hours ends every store that it reaches. Five council seats, the only evaluator, or both auditors together end all of them. Each needs a new store, after which leases issue again.
- **D, cause a pause that the choices do not support.** One issuer can, when its controlled holders suffice. The operator can, with the clock, the files or the roster. The witness can, by refusing changes when the real result is close. Eight council seats can, but only towards a provider store with no lease yet, or on the day after a true qualifying day.
- **E, stop the daily record for good.** The operator can. The witness can by silence over a midnight, unless the clock is set back. An issuer's mandate ending also does it, but that is an event and not an act of the issuer.
- **F, change or forge a published count.** Only the operator can. Eight council seats can make a provider accept totals that were never published, but the registry's own record stays correct.
- The provider never compares the totals with the registry. It checks signatures, arithmetic and its stored checkpoint.

The sentence "no single kill switch" (`docs/ARCHITECTURE_SPEC.md:146`) does not describe this reference. The single parties that can stop all renewals are an issuer, the evaluator, the witness and the operator.

## Terms

- **Provider store**: the file in which one provider keeps its lease state.
- **Pin**: the last daily record that a provider store accepted. Later histories must contain it.
- **B-record**: the shared daily record is unusable, so new stores fail too.
- **B-stores**: existing stores are finished, but a new store with the original checkpoint works.
- **Operator**: whoever runs the registry host. Its rows assume that eight honest council seats sign what the registry reports. They cannot see private choices, so they cannot check it.
- **Synthetic holder**: a holder whose key the issuer controls.

## Table

"Script NN" was run here. "Known" was established in the other checkouts listed at the end. "Read" means by reading only.

| Party | A stop for a while | B stop for good | C prevent a due pause | D unsupported pause | E end daily record | F forge a count | G learn a choice | H block one member | I extra lease time |
|---|---|---|---|---|---|---|---|---|---|
| One holder | No (read) | No (read) | No (read, note 1) | No (read, note 1) | No (read) | No (read) | Only with note 2 | No (read) | No (read) |
| One issuer | Yes, through B (known) | **Yes**, B-record (known; script 05) | **Only with** enough reach (04) | **Only with** enough reach (04) | Only when its mandate ends (known) | No, it changes inputs only (read) | **Only with** revoking the member while no other total changes (06) | **Yes** (03) | No (read) |
| Five council seats | **Yes** (01) | **Only** B-stores, after up to 24 h (01) | No, work stops anyway (01) | No (read) | No (01) | No (read) | Only with note 2 | No (read) | No (read) |
| Eight council seats | Yes, as for five (01) | **Only** B-stores (01, 02) | **Only with** lab, provider, evaluator and auditor (02) | **Only with** a new store or a true qualifying day before (02) | No (read) | Only towards a provider (02) | Only with note 2 | No (read) | No (read) |
| Lab | **Only** its own leases (07) | **Only** its own stores (07) | No (07) | No (read) | No (read) | No (read) | Only with note 2 | No (read) | No (read) |
| Provider | Only its own leases (07) | Only its own stores (07) | **Only for its own work** (09) | Only for its own work (read) | No (read) | No (read) | Only with note 2 | No (read) | **Yes** (09) |
| Evaluator (one exists) | **Yes** (07) | **Only** B-stores (07) | No (07) | No (read) | No (read) | No (read) | Only with note 2 | No (read) | No (read) |
| One auditor of two | No, the other can sign (07) | No (07) | No (07) | No (read) | No (read) | No (read) | Only with note 2 | No (read) | No (read) |
| Both auditors | Yes (07, one missing signature) | Only B-stores (07, read) | No (07) | No (read) | No (read) | No (read) | Only with note 2 | No (read) | No (read) |
| Witness | **Yes** (08) | **Yes** B-stores (08). B-record **only with** a midnight missed and no clock set back (08) | **Only with** a close result, by refusing changes (08c) | **Only with** a close result, by refusing changes (08c) | **Only with** a midnight missed and no clock set back (08) | **Only with** two copies run by the operator (08b) | Only with note 2; it sees digests only (read) | **Yes**, while it refuses (08, 08c) | No (read) |
| Registry operator | **Yes** (10) | **Yes**, B-record (10c) | **Yes** (10b, 11b, 12) | **Yes** (10a, 11b) | **Yes** (10c, 11d) | **Yes** (11b, 11c) | **Yes** (11a) | **Yes** (10) | **Only with** control of the provider's clock (10d) |

Note 1. One holder can tip a result by one legitimate choice, including by withdrawing ON (known, `repro/05`). That is the rule working on a real choice, so it is not counted here.

Note 2. The totals are public. Anyone who knows that only one member changed can read that choice (known, `crypto-privacy/repro/08`). No role is needed.

Reading basis for the "No (read)" cells:
- Only a holder's own signature changes a choice (`reference/registry.cjs:121-125`).
- Only the registry writes totals (`registry.cjs:181-209`).
- A deadline is always slot plus 24 hours (`core/policy.cjs:75`).
- ON needs all four private roles (`reference/provider.cjs:28-33`).
- OFF needs only the council (`provider.cjs:27`).
- Every day's cap is rechecked (`reference/tally.cjs:40-42`).

## New cells

**01. Five council seats.** `01-five-council-withhold.cjs`. Seven signatures renew nothing. The five may miss three six-hour slots and then sign again with no lasting effect: "they sign again before the deadline: renewed". If the lease reaches 24 hours: "all sign from 30 hours on, same provider store: withheld, state expired". A new store with the same packet gives "renewed". The daily record is unaffected. When the true result is OFF, they can stop the OFF from being recorded, but no work runs: "state new, covered work stopped".

**02. Eight council seats, invented history.** `02-eight-council-invented-history.cjs`. The registry said 11 OFF of 20, result ON.
- A store with no lease yet accepted an invented OFF: "state off, covered work stopped". It stays finished afterwards.
- A running store pins each accepted day, so two invented days are needed after the pin. The lease ends first: "two invented OFF days, on day 5: withheld, state expired". The work still stops, through expiry.
- If the last true day already qualified, one invented day is enough: "one invented day, running lease: withheld, state off, covered work allowed". Work runs only until the existing deadline.
- An invented ON fails with council signatures only, and with any one of the other four missing. With all four it gives "renewed", also when the true result was OFF. That store then no longer recognises the true signed OFF: "next slot, the true signed OFF: withheld, state issued". Its lease can still run out.

**03. One issuer against one member.** `03-issuer-one-member.cjs`. After revocation, every attempt was refused: change, withdraw, ask for status ("inactive credential"), and enroll again through the same or another issuer ("duplicate or invalid renewal"; with a new tag and the same key "UNIQUE constraint failed"). Only a new tag with a new key worked, which amounts to a second identity. A refusal to renew has the same end when the credential lapses, and no other issuer can renew it. The code has no appeal.
- Part 03c: issuer5 enrolled the tag of a person who had not yet enrolled, with a key that it held. It chose ON for that tag. The person was then refused by their own issuer, and issuer1 could not revoke the entry. An issuer can therefore block people who are not its members.

**04. Synthetic holders within the cap.** `04-issuer-synthetic-holders.cjs`.
- In the fixture (17 of 100 real members), the cap leaves room for three. Three synthetic OFF turned 11 of 20 into 14 of 23 and ON into OFF. Two were not enough. One synthetic ON turned a due pause (12 of 20) into ON (12 of 21).
- Issuer0 revoked its 17 real members and enrolled 20 of its own. The result was OFF ("20 OFF of 29 choices, 103 eligible") although no real member chose OFF.
- For a pool of 10,000: "synthetic OFF needed when nobody else chooses: 1501 (15.01%)". At the 20% cap, synthetic OFF confirms a pause against real ON choices up to 13.33% of the pool. Synthetic ON blocks a pause when real choices are all OFF, up to 29.99% of the pool.
- "Enough reach" in the table means these limits. The registry only checks signatures and cannot see that a holder is synthetic.

**05. One issuer revokes its own members.** `05-issuer-revokes-its-pool.cjs`. After 16 revocations the pool was 84, and another issuer's 17 members exceeded 20%: "refused: issuer concentration or empty pool". The next day was balanced again at 17 of 100, with the same refusal. With 15 revocations the decision stayed ON. The issuer never exceeds the cap itself, so the public record points at issuers that did nothing. This depends on how full the other issuers are. With exactly equal shares of six, removing one whole issuer leaves 20% each, which is allowed.

**06. One issuer learns a choice.** `06-issuer-learns-choice.cjs`. The issuer revoked one member and compared two public totals. It read OFF, ON and "none" correctly for three members. It works only if no other total changes that day, or if the issuer knows the other changes. The member loses the credential.

**07. Lab, provider, evaluator, auditor.** `07-private-signers-withhold.cjs`. Each missing signature gave "withheld", and signing again before the deadline gave "renewed". Lab0 affected only its own lease. Auditor1 could replace auditor0. The fixture has one evaluator, so that single party reaches every lease: "evaluator withholds until the deadline, then signs: withheld, state expired". A confirmed OFF needs none of them: "packet holds: history, quorum; provider: withheld, state off".

**08. Witness.** `08-witness.cjs`.
- Silence: withdrawals, provider checks and even reading the public totals fail at once with "witness silent". A provider check gives no answer although 18 hours remained on the lease. After a short silence all resumes.
- Silence over a midnight: the cutoff at the true time stays "refused: cutoff" on later days. A clock set back to the missed midnight was accepted, as in the known case `repro/04`.
- 08c, answering only at cutoffs: every change was refused while counts and leases continued. One blocked OFF kept a result ON that would have been OFF. One blocked ON confirmed a pause that would not have been due. The witness cannot read which choice it blocks, but it sees the time of each request.
- 08b, two successors: two copies of one registry both continued and gave ON and OFF for the same day. The honest witness refused the second copy ("witness mismatch"). The witness needs the operator for this, because it holds no registry files.

**09. Provider.** `09-provider.cjs`. After a confirmed OFF, the provider deleted its state, made a new store, set its clock back two days and replayed an old ON packet: "renewed, state issued, covered work allowed". 100 more checks at the same frozen time were all allowed. With a true clock the old packet failed. The gate returns a value and does not control the work, so a provider can also ignore it. `docs/VERIFICATION.md` already says that a hostile host could do this. Before any OFF, a new store turns an expired lease into a fresh one of 24 hours (known, `crypto-privacy/repro/02`).

**10. Operator, clock alone.** `10-operator-clock.cjs`.
- 10a: two cutoffs closed in one moment turned a majority that lasted an hour into "result for day 3: OFF". The member's return to ON was "refused: clock rollback".
- 10b: four cutoffs closed ahead fixed an ON result. Four members who then chose OFF were refused. The lease was still renewed on day 3, provided that the council signs the record cut off at day 3. Signing the whole record gives "incomplete history".
- 10c: 95 cutoffs closed in one go left 0 eligible. All use at the true time was refused, and after everyone renewed on day 96 the decision was still "refused: issuer concentration or empty pool". That is B-record.
- 10d: a clock that stands still refuses withdrawals ("edit window"), publishes nothing and lets leases run out. A provider that takes the same frozen clock stays allowed without end. A provider clock moved back by one millisecond ends in "state fault" for good.

**11. Operator, files, storage key and witness access.** `11-operator-files-and-key.cjs`. 11a reads choices directly. 11b rewrites one choice: 11 OFF was published as 12 with result OFF, and 12 as 11 with result ON, which renewed a lease. The registry and the witness both accepted the change. 11c rewrites counts already published. A provider that had pinned the true record withheld, but a store set up with the rewritten checkpoint accepted them. 11d deletes the checkpoint file: the registry does not reopen, and a new one cannot use the same witness stream. A copy kept elsewhere would restore it, so 10c is the stronger evidence for E.

**12. Operator, roster.** `12-operator-roster.cjs`. A provider given a roster of the operator's own keys renewed on an invented ON while the true result was OFF. A provider with the true roster refused the same packet.

## Known cells, not redone

- `/home/claude/rsi-review/review/claude/repro/`: 02 (cap exceeded), 03 (mandate ends), 04 (missed cutoff), 05 (withdrawing ON). I ran 02, 03 and 04 again in that checkout and all three still reproduce.
- `/home/claude/wt-crypto/review/claude/crypto-privacy/repro/`: 02 (two stores, one packet), 04 (undo a withdrawal without a key), 08 (totals reveal a change). Not run again.
- `/home/claude/wt-adapter/review/claude/adapter/repro-late-proposal.cjs` (a late request stops the store). Not run again.

## What I could not check

- Real institutions, networks, clocks and separate hosts. One test process plays every party.
- Whether an honest council would notice an early cutoff, a sudden revocation wave or a rewritten choice. No code describes how a council seat decides to sign.
- Groups of different kinds acting together, apart from the cases above.
- The issuer-level review for registration spikes (`docs/ARCHITECTURE_SPEC.md:140`). It has no code in `reference/`.
- Both auditors withholding together was not run separately. It follows from the run with no auditor signature.
- Pull request 5 and other unmerged work. All results are for `main`.

## Questions for human reviewers

1. The amendment process (verified voters): should one party's act or absence be able to end all later decisions, and who may declare a day unusable?
2. The founding coalition and voters: who hears a member whom an issuer revoked or refused, and who may correct a tag taken by the wrong issuer?
3. Provider and council designers: is it intended that a 24-hour signing gap ends a provider store for good, and who may authorise a new one?
4. Council designers: how should a seat confirm that the totals it signs are the published ones, and closed at the true time?
5. Security reviewers: who should run the witness and the clock, independently of the registry operator?
6. Industry and auditors: what outside evidence would show that a provider's clock and state are honest?
