# Architecture Specification

**Open proposal.** The [offline demo](../demo/index.html) uses sample data. This specification describes an intended system. All thresholds, institutions and enforcement arrangements remain proposals.

[System overview](../README.md#system-overview) · [Proposed founding clause](../README.md#proposed-founding-clause) · [Open questions](OPEN_QUESTIONS_FOR_SOCIETY.md)

## Overview

The two interfaces share a protocol. Verified information travels from labs to the public. Authorization travels from verified voters to participating labs and compute providers.

![Public alerts and votes, automated governance, industry leases and the two sunset rules](../assets/rsi-system-overview.svg)

| Component | Responsibility | Details |
|---|---|---|
| Public phone view | Show free, independently verified breakthroughs and let verified people vote after activation. | [Part 1](#part-1---public-view) |
| Shared governance protocol | Check signed verdicts, count ballots, apply renewal rules and enforce sunsets. | [Sunset rules](#sunset-rules) and [voting thresholds](#24-thresholds-and-rule-changes) |
| Private industry plug-in | Submit minimal release records and enforce lease expiry for covered rollouts. | [Part 2](#part-2---industry--plug-in-rail-the-civic-lease-rail) |
| Temporary founding coalition | Set up participation, inspections and contracts. Transfer validated tasks and retire operator privileges. | [Part 3](#part-3---neutral-founding-coalition-the-buyers-covenant) |

## Sunset rules

The [proposed founding clause](../README.md#proposed-founding-clause) separates **public authority** from **administrative access**. Verified people decide the rules and vote ON or OFF. Automation executes published decisions. Neither an operator nor software can change its own mandate, extend its term or cast a person's vote.

### Protocol amendments

1. Publish the proposed text, the affected rule, effective date, expiry date and exact fallback before a vote. The fallback must still be valid when the change expires. It cannot restore an expired grant of authority.
2. Verified voters must ratify the change. Record the result, dates and fallback in the public log without exposing individual ballots.
3. At expiry, apply the fallback automatically unless voters have ratified a successor with its own expiry date. Silence, a delayed vote or an operator request cannot extend a rule.
4. Publish the outcome. If the fallback cannot run safely, suspend the affected task and report why. Expiry cannot issue an ON signal, cancel a safety hold or bypass restart conditions.

### Administrative roles

Every role starts with a public list of duties, permissions, an end date and an independent test for each replacement. This covers council and signer duties, including temporary manual overrides. A renamed role or replacement contractor inherits the same limits.

| Event | Required outcome |
|---|---|
| Independent tests pass | Transfer that task immediately, remove its manual permissions and log the result. End the role when its last duty transfers. |
| A mandate ends without validated automation | Revoke access and pause the affected task. Publish the gap. |
| December 31, 2045 | By the end of the day, all remaining human administrative positions and privileges expire, including unfinished terms. Human voting and ratification continue. |

If a paused task is necessary for lease renewal, no new lease can issue without the required evidence. Existing leases expire on their own schedule. A paused reporting task alone does not halt deployments. Existing critical services and isolated safety work retain the protections in Parts 2 and 3.

Independent evidence still matters. Checking a signature does not establish that a breakthrough works. Outside evaluators, auditors and citizens may submit evidence or objections without gaining administrative access. Where a duty requires judgment that cannot be independently validated, the protocol cannot silently delegate it to an AI.

The tests, fallback conflicts, continuity of legal duties and the transition from council sign-off remain [open design questions](OPEN_QUESTIONS_FOR_SOCIETY.md#e14-how-does-a-rule-expire).

---

## Part 1 - Public View

### 1.1 One-line breakthrough headline cards

The front of the Public View leads with concrete breakthroughs society can actually use, not abstract status words.

- Each card is **one line**: the breakthrough in plain English, plus how to access it. Illustrative examples: "Universal Cancer Cure - Free (Clinic)", "Clean Water - Free", "Electricity - Free".
- A single **Details** button opens the detail drawer.
- No jargon, charts, scores, or feeds on the front.
- Headline rules: 60 characters or fewer, no unverified superlatives, how to get it required, plus a link to the breakthrough's plain-language Official Rules.
- **Official Rules (anti-abuse terms only):** each breakthrough links to plain-language Official Rules that cover abuse only, such as resale, hoarding, or fraud. They are drafted and signed off by licensed lawyers in each jurisdiction. They may never restrict who is eligible or require anyone to sign up. Who pays for free breakthroughs is an open question (see [A6](OPEN_QUESTIONS_FOR_SOCIETY.md)).
- A lab's draft headline is held back until an independent evaluator marks the claim verified against real-world outcome records. Unverified headlines never reach the front card.
- **Retraction rule (always on, no exceptions):** if a verified breakthrough later fails or stops being free, the pulse publishes a plain correction line. That correction counts as that day's single alert.
- **Minimum floor for headline checks:** a cooling-off window, so no headline goes out until the breakthrough is actually deployed and free, and evaluator rotation, so the same evaluator cannot repeatedly verify the same lab. The temporary council may propose stricter checks for voter ratification under the [sunset rules](#sunset-rules). It cannot lower the minimum. Better strategies come in through the open public process.
- **Zero intake questionnaire:** every human sees the exact same universal one-line alert (readable in ~5 seconds, no personalization or filter bubbles).
- **Strict anti-hype breakthrough bar (free, no strings attached):** every breakthrough on the pulse must be independently verified (never self-reported by the lab), actually working (no marketing, teaser demos, or cherry-picked benchmarks), publicly accessible to anyone, including people who never sign up or verify (no invite-only waitlists), and **free with no strings attached**. Rollouts include clear anti-abuse terms and conditions solved in advance (for example, preventing hoarding or resale of free water or electricity) without adding commercial catches.
- **Rare `[INTERNAL]` speedometer alarm:** verified internal AI self-improvement jumps surface on the daily line only when independent verifiers confirm a hard threshold has been crossed. Crossing it never triggers an automatic pause—humanity's live ON/OFF vote is the speed limit.

### 1.2 Adaptive Details drawer

Behind **Details**, the same verified record can be shown in the style that suits the reader. The presentation is chosen for the reader, never controlled by the submitting lab.

| Style | What the reader sees |
|---|---|
| **A - Breakthrough Bulletin** | A short plain-language bulletin of what was verified, plus a rare **Red Safety Hold** banner if an independent evaluator has flagged a safety concern |
| **B - Two Lanes** | Two clearly separated lanes: **Drops** (new breakthroughs now available) and **Safety Pauses** (rollouts paused for review) |
| **D - Countdown to Unlock** | A milestone view: the next unlock, progress stage, expected window, and gates remaining |

Every detail view names the independent evaluator's signed verdict and links to the public summary. Confidential evaluation material stays with the evaluator.

### 1.3 Binding Proof-of-Personhood public switch

After global activation, the proposed switch would bind participants through their published enforcement terms. The demo only simulates a vote.

- **Verified humans only.** Before a vote counts, the system verifies that the voter is a real, unique human, in a privacy-preserving way (see 2.1).
- **ON:** verified breakthroughs keep rolling out for participants, and users are notified of new unlocks.
- **OFF:** when verified human consensus turns OFF under the published threshold rule, participating labs and compute providers actually pause the covered rollout.
- **Global activation gate (non-negotiable):** the binding ON/OFF switch activates only when frontier AI developers and compute providers are plugged in, and human verification is universal, free, and accessible to all of humanity. The industry side is measured as a share of frontier compute, not as every single lab, so one holdout cannot block activation forever. Verification is open to all of humanity, never a small or single-region club, and neither side can be deadlocked by opt-outs. Both halves are shown on two independently audited public counters: the **Global Plug-In Progress Bar** and a **Verified Humans Plugged In** counter. "Frontier" must be defined so a lab cannot dodge the gate by claiming it is not frontier. The exact shares, formulas, and the definition of "frontier" are open questions (see [A5](OPEN_QUESTIONS_FOR_SOCIETY.md) and [B5](OPEN_QUESTIONS_FOR_SOCIETY.md)).
- **Unconditional access:** people who never sign up or verify still get every free breakthrough on the pulse. Verification is only for voting.
- **People control the switch.** The temporary 12-seat council (see 3.3) checks inspections, retractions and disputes during the transition. It cannot choose ON or OFF.
- Before global plug-in is reached, the switch stays **visibly locked** beside two bars, each with its own "arms here" line: the **Global Plug-In Progress Bar** (share of frontier compute) and the **Verified Humans Plugged In** counter, each showing progress toward its own threshold (thresholds open; see [A5](OPEN_QUESTIONS_FOR_SOCIETY.md) and [B5](OPEN_QUESTIONS_FOR_SOCIETY.md)) with no live shadow vote—partial pauses defeat the point of linking all of humanity to the global pace of RSI, while the Public View still delivers verified one-line breakthrough alerts as life-changing advancements arrive. Once a year on **World Switch Day (Jan 1 / New Year's Day)**, the switch unlocks in sandbox mode across a rolling ~48-hour window covering every local Jan 1 (`UTC+14` to `UTC-12`, one vote per verified human) to test human verification and the 24-hour pause plumbing at global scale.
- **Honest limits:** the switch has no effect on anyone who has not plugged in, and the page says so beside the switch.

### 1.4 Notices

Outward-facing alerts use the consistency of an emergency alert format without the alarm tone: calm wording, a fixed field order, the breakthrough, how to get it, and a Details link. Alerts are also available through routes that do not require a smartphone, such as text message or print.

- **Max one alert per day:** outward push alerts are hard-capped at one per day, and quiet days send nothing. If multiple verified breakthroughs land on the same UTC day, they bundle into that single line (for example, *"50 verified breakthroughs today..."*) so people feel the real pace of acceleration without news-app spam. Devices deliver that universal line during calm local daytime hours so no one is woken up overnight.

---

## Part 2 - Industry / Plug-In Rail: the Civic Lease Rail

Participating labs and compute providers hold short operating permits ("leases") that renew only while verified humans say ON. When the audited vote meets the OFF rule, renewals stop. Participating providers pause covered rollouts by the time their current leases expire.

### 2.1 Proof of Personhood

[Verification and lease decisions](VERIFICATION.md) describes the evidence required at each step. Credential formats alone do not establish global uniqueness. The demo uses fictional results for every external check.

- **Use credentials people already have:** national or regional mobile ID and eID, regulated identity checks, bank-grade identity verification, or in-person civic sign-up at libraries, universities, and civic nonprofits.
- **No name or face handed over.** The proposed design would minimize disclosed information and require independent tests for unlinkability. The institution stores no names, faces, biometrics, ID numbers, or network histories.
- **One human, one vote per day.** Each 24-hour period uses an anonymous one-use tag to prevent duplicate ballots. A live system must make tags unlinkable across days and consume them atomically with ballot acceptance.
- **No single issuer dominates:** no issuer may represent more than 20% of active credentials in the binding tally; sudden registration spikes trigger an issuer-level review.
- **Liveness:** flipping the switch requires a device user-presence check and a fresh challenge, without capturing biometrics.
- **Inclusion:** in-person civic events and limited vouching by already verified humans help people without digital credentials. Reading alerts requires no verification. No unofficial vote runs while the switch is locked.

### 2.2 OFF means a real stop: 24-hour leases

- **No single kill switch.** The starting design uses 12 independent signers in four equal groups. Any human signing privileges are temporary. An automated replacement must preserve independent checks without letting one operator or system control the outcome. While ON holds, renewals are signed automatically. When the audited tally crosses the OFF rule, signers are protocol-bound to withhold renewal.
- **24-hour leases**, renewed every 6 hours while ON. Covered rollouts and public deployment endpoints pause or return to the last cleared baseline within the lease window. Isolated safety evaluation, defensive monitoring, and rollback environments stay operational.
- **Dead-man's-switch lapse rule:** if the signed ON signal is missing, withhold renewal. Any grace period fits within the existing lease. At expiry, the provider pauses the covered rollout. A late signal cannot revive the expired lease.
- **Binding tiers, labelled per participant:** none (not plugged in), contract only, gateway lease enforced by the cloud or API provider, statute in an enacting jurisdiction, and prospective hardware leases. Each record states exactly what makes its pause binding, and never claims binding force where none exists.

### 2.3 Where the pause bites

Leases are bound to **both**:

1. **Registered releases** and deployment services, checked by independent evaluators; and
2. **Compute-level capacity categories** at the provider.

Binding at the compute layer means renaming or relabelling a product ("research preview", "internal tool", a partner-branded endpoint) cannot dodge a pause.

### 2.4 Thresholds and rule changes

- **Activation precondition:** no binding pause can trigger until the global activation gate in 1.3 is met: the required share of frontier compute plugged in, and universal, free, accessible human verification live for all of humanity.
- **Pause:** once active, OFF triggers only if, for two consecutive 24-hour periods, verified turnout exceeds the published floor (about 15% of the active verified pool) and OFF reaches at least **60%** of votes cast.
- **Restart (symmetric):** a pause ends only when its timer has run and ON reaches at least **60%** for two consecutive periods, the same bar OFF needed to pause, and any Red Safety Hold has been cleared by a fresh signed evaluator conclusion.
- **Pause length:** a first pause lasts 7 days; a repeat within 30 days lasts 30 days with a mandatory independent re-audit.
- **Rule changes.** All amendments, including threshold changes, require verified voter ratification, an expiry date and a published fallback. A rollout vote cannot amend the rules. See [Sunset rules](#sunset-rules).

### 2.5 Verification and the honest coverage strip

- An append-only public transparency log records every lease, voting-period result, evaluator signature, amendment, fallback and transfer or expiry of administrative access, and anyone can mirror it.
- Outside auditors probe covered public endpoints to confirm they actually halt or downgrade within 24 hours of lease expiry. A mismatch triggers an automatic breach badge.
- A permanent **coverage strip** beside the switch shows the share of frontier compute the switch actually reaches, in three buckets:
  - **LIVE TESTED** - plugged in, and an outside auditor has watched the pause work.
  - **NOT PLUGGED IN - OFF SWITCH DOES NOT APPLY** - unsigned labs and providers.
  - **SOVEREIGN-EXEMPT - OFF SWITCH DOES NOT APPLY** - capacity carved out by a government order, removed from the covered figure and shown publicly.

### 2.6 Low-friction plug-in, zero trade secrets

Labs submit one small signed record per release: a headline of 60 characters or fewer, how to get it, a link to its Official Rules, and detail text for the three detail styles. The rail never ingests model weights, training data, architectures, or unreleased roadmaps.

Illustrative record (example values only):

```json
{
  "record_id": "CLR-2027-00419",
  "schema_version": "1.0",
  "submitted_at": "2027-03-14T08:00:00Z",
  "binding_status": {
    "tier": "GATEWAY_LEASE",
    "lease_expires_at": "2027-03-15T08:00:00Z"
  },
  "front_card": {
    "headline": "Universal Cancer Cure",
    "access_summary": "Clinic access",
    "price_display": "Free",
    "official_rules": "https://example.org/rules/CLR-2027-00419",
    "verification_status": "VERIFIED"
  },
  "detail_views": {
    "bulletin": "Independent evaluators confirmed the published outcome before release.",
    "lane": "DROP",
    "countdown": { "milestone": "Full clinic rollout", "stage": "3 of 4" }
  },
  "evaluator_conclusion": {
    "verdict": "PASS",
    "public_summary_hash": "sha256:..."
  },
  "signatures": ["lab", "evaluator", "compute_provider", "lease_authority"]
}
```

The lab signs card metadata. The evaluator signs claim accuracy, verdict, and any safety hold; the compute provider signs enrollment and lease enforcement; the lease authority signs that the period is ON and the lease is valid. A live verifier must validate each role independently. Names in this example are placeholders. Evaluators inspect confidential material privately and publish only a signed verdict.

The separate [renewal request](VERIFICATION.md#example-renewal-request) identifies the enrolled release, provider, capacity and revision. Only current evidence for that exact scope may authorize renewal.

### 2.7 Prior Art & Interoperability with Enforcement Rails

The 24-hour Civic Lease Rail is designed to be **enforcement-agnostic**. It defines *who* decides (verified humans, through the public switch), *when* a covered rollout must pause (lease non-renewal), and *how* that decision is recorded and audited. It does not prescribe *what physically or legally forces* a participant to comply. That binding force can come from different enforcement rails, and the binding tier labelled on each participant's record (see 2.2) states which one applies:

- **Contractual rails (early stage):** buyer procurement clauses, performance bonds, and arbitration, as described in Part 3.
- **Hardware-enabled rails:** [cryptographic chip licensing and FlexHEGs](https://www.lesswrong.com/posts/ywrgeAPMn83FxzFBk/how-could-the-us-and-china-verifiably-slow-ai), [TEEs for privacy-preserving monitoring](https://www.lesswrong.com/posts/kauQxzfS7fT5yHN8C/on-tees-for-privacy-preserving-monitoring-in-ai-governance), and hardware-level pause designs such as the ["hardwired pause"](https://www.lesswrong.com/posts/jT272BNHFzgAR5u2m/hardwired-pause-should-likely-be-your-favorite-pause-plan).
- **Statutory rails:** shutdown authorities such as [California OES shutdown powers](https://www.lesswrong.com/posts/S4epyDcpw9nZrLAxq/how-should-california-oes-use-shutdown-powers), and international arrangements such as [GPU shutdown treaties](https://www.lesswrong.com/posts/hbyZ4enqC9PpBwPuz/shut-it-all-down-is-currently-the-best-option-for-an).

The lease's lapse-unless-renewed logic is related to existing work on [dead-switches as AI safety tools](https://www.lesswrong.com/posts/6zQTpEdEqWpGgcfyZ/dead-switches-as-ai-safety-tools). The public switch and coverage strip address the civic-mandate side raised by [social-movement proposals](https://www.lesswrong.com/posts/aoqhszdEWqcFWbnda/existential-ai-safety-needs-an-effective-social-movement).

In every case, the rail layers *above* the enforcement mechanism: it passes a lease state (ON, OFF, or lapsed) and asks for one small signed record per release. It never asks labs for model weights, training data, trade secrets, or confidential evaluation material. Whether this layer can be binding on its own before hardware or statutory enforcement exists is left open (see [E6](OPEN_QUESTIONS_FOR_SOCIETY.md)).

---

## Part 3 - Neutral Founding Coalition: the Buyer's Covenant

The proposed coalition would help buyers negotiate enforceable commitments and arrange independent inspections. Its administrative powers are temporary. Neither the coalition nor a successor system can decide how people vote.

### 3.1 Uncapturable legal home

The proposal separates two functions across ownerless bodies. Neither body may retain human control of the protocol beyond the [administrative deadline](#administrative-roles). How each could meet continuing legal obligations is [unresolved](OPEN_QUESTIONS_FOR_SOCIETY.md#e16-which-duties-could-outlast-the-council).

- A **Swiss foundation** holds the mission, the public page, the vote, and the standard.
- A **Dutch stichting** holds the contracts, performance bonds, and enforcement rights. It must enforce when written triggers are met and cannot waive a breach. The proposal calls for neutral arbitration. Cross-border enforcement remains an open question.

### 3.2 Who is in, and who is barred

- **Founding members:** consumer, civil-liberties, labor, and disability organizations; universities and scientific academies; independent evaluators with no lab ownership; public-interest technologists; and anchor buyers such as hospital groups, universities, cities, and pension administrators. **Buyers bring leverage, not governance:** they get no seats.
- **Barred from seats, funding, and operations:** frontier labs, compute providers, leading chip suppliers, their affiliates and trade bodies; anyone holding more than 1% of such a company; governments as funders or operators; political parties. Labs may comment publicly on drafts, on the published record, with no vote.

### 3.3 The 12-seat council

These are **transition rules**. Each administrative duty ends at handover or expiry. By December 31, 2045, all council terms and powers end. Council seats cannot turn into permanent sign-off requirements. If independent validation of a replacement is incomplete, the affected task pauses.

| Feature | Rule |
|---|---|
| Composition | Four equal groups of three: civic and public-interest bodies, independent evaluators, jurisdictional regulators, technical and academic trustees |
| Selection | Published conflict screening, then a lottery. Civic seats are drawn from all verified humans, like citizens' assemblies (open: better ideas welcome) |
| Limits | At most two seats per country, one staggered term of up to three years, subject to earlier sunset |
| Quorum | 8 of 12 to confirm the verified vote; signers have no discretion over the outcome |
| Removal | By 7 of the other 11, or by citizen recall |
| Vacancies | Show vacancies publicly. While the manual council is required, all 12 seats must be filled before the first binding lease. |

**Open areas: better ideas welcome.** Four parts of the council design are not settled. Each is also listed in [OPEN_QUESTIONS_FOR_SOCIETY.md](OPEN_QUESTIONS_FOR_SOCIETY.md).

- **Lottery pool (open: better ideas welcome).** Civic seats are drawn by lottery from all verified humans, like citizens' assemblies, after published conflict screening. The pool is not limited to credentialed experts, so the council does not become a small club, and the protocol never becomes a world government. How the evaluator, regulator, and technical seats are filled is still open (see [E7](OPEN_QUESTIONS_FOR_SOCIETY.md)).
- **Deadline if a vote stalls (open: better ideas welcome).** Because 5 of 12 can block an 8-of-12 vote, a deadline and default rule is needed so stalling cannot freeze decisions (see [E8](OPEN_QUESTIONS_FOR_SOCIETY.md)).
- **The council does not hold the switch (open: better ideas welcome).** The council referees checks such as inspections, retractions, and disputes. Humanity's global vote is the speed limit, as stated in the global activation gate in 1.3 (see [E9](OPEN_QUESTIONS_FOR_SOCIETY.md)).
- **Automating administration.** Until each transfer, temporary referees remain accountable for manual checks. Validated software may execute a published rule, such as checking for a missing verdict. It cannot decide a disputed policy, grant itself more time or replace voter consent (see E13 and [E14–E16](OPEN_QUESTIONS_FOR_SOCIETY.md#e14-how-does-a-rule-expire)).

**Funding:** capped at 5% per source and 30% per category. Labs, compute providers, and governments contribute nothing. Launch requires 24 months of operating funds committed from at least 20 sources. Penalties are paid to affected buyers, never to the institution.

### 3.4 The binding wedge: buyer procurement

Anchor buyers (a starting target of at least 25 buyers covering $2 billion or more per year in AI and cloud spending) write the Civic Lease clause into purchasing contracts. This pushes leases down onto compute providers; insurers and lenders can reinforce it later.

- **Lease clause:** the supplier keeps registered releases and frontier-capacity categories under live 24-hour leases, and its compute providers sign the same terms.
- **Snap-in clause:** obligations go live only once at least two competing labs and 20% of frontier compute are live, so nobody pauses alone.
- **No-substitution clause:** during a verified pause, buyers do not move the paused work to an unsigned supplier.
- **Anti-dodge test:** another scheme counts as equivalent only if it has all five of: a pause trigger outside industry and government control; coverage of compute as well as releases; automatic lapse when authorization is missing; independent pause drills with public results; and contractual or statutory remedies for breach.
- **Scope of a pause:** new releases and registered frontier capacity. Existing services that hospitals or other critical users depend on are not shut off.
- **Competition law** is a real gate: buyers decide individually, share no price information, and stay free to leave; suppliers sign bilateral contracts with the stichting. Competition counsel and authorities must clear the design before activation.

### 3.5 Verification before any stamp

- Coverage is counted in three separate numbers: pledged, signed, and **live and tested**. Only live and tested appears as coverage.
- **No stamp on signature.** A participant counts as live only after an outside auditor has witnessed a lapse test, repeated via **unannounced monthly sandbox lease inspections** performed by a rotated auditor the auditee does not pay. These inspections are lab-only (zero public notifications) and publish as a simple public pass/fail badge on the registry. Unconfirmed capacity is shown as uncovered, never as pending.
- Coverage of the highest frontier compute tier is published separately, so broad coverage of less consequential capacity cannot hide an uncovered frontier.
- One auditor-confirmed unleased delivery during an OFF window strips a provider's plugged status across all tiers, automatically, with no discretion to waive.

### 3.6 An honest Day 1 and rollout

On Day 1 the page says plainly: **"Public switch: not yet binding. Coverage: 0%."** It is still useful, because it delivers the breakthrough headlines and how to get each one, free.

| Stage | Exit condition |
|---|---|
| Stage 0 - Seed coalition (months 0-9) | Both legal bodies exist, all required transitional seats are filled or their functions have passed independent validation, funding committed, at least 25 buyers adopted the rule, competition-law clearance documented, one provider passed an unannounced sandbox lease inspection |
| Stage 1 - Initial plug-in milestone (months 9-24) | At least 20% of frontier compute plugged in and passing unannounced monthly sandbox lease inspections; at least two competing labs and two providers plugged in; annual Jan 1 World Switch Day sandbox test passed (binding switch stays visibly locked pending global plug-in) |
| Stage 2 - Majority plug-in milestone (months 24-48) | At least 60% plugged in and passing unannounced monthly sandbox lease inspections for 180 consecutive days; lease compliance written into procurement or statute in at least two jurisdictions; annual Jan 1 World Switch Day sandbox test passed (binding switch stays visibly locked pending global plug-in) |
| Stage 3 - Global activation | The required share of frontier compute is plugged in, and universal, free, accessible human verification is live for all of humanity (exact thresholds open; see [A5](OPEN_QUESTIONS_FOR_SOCIETY.md) and [B5](OPEN_QUESTIONS_FOR_SOCIETY.md)); the binding ON/OFF switch activates |

**24-month honesty rule:** if 20% is not plugged in and drill-tested by month 24, the page drops the word "binding" from its future promise. Reaching global coverage will likely require domestic law.

The lead design's own estimate: about 30% odds of reaching 20% live coverage within 24 months, and about 12% of reaching 60% within 48 months.

---

## Design principles

1. **Breakthroughs first.** People should see what they can actually use.
2. **Real, not placebo.** A public switch must do what it says, or say plainly that it does not yet.
3. **Trust, but verify.** Only independently witnessed stops count.
4. **Honest about limits.** Show who is not covered, right beside the switch.
5. **Open protocol, private secrets.** Publish the rules and the loopholes; keep capabilities, keys, personal data, and trade secrets private.
6. **Neutral.** No lab, company, or government controls the institution.
7. **Temporary administration.** Every amendment expires, every administrative role ends, and people retain the vote.

## This is not a government

*Open: better ideas welcome (see [E10](OPEN_QUESTIONS_FOR_SOCIETY.md)).*

The protocol has no taxes, no laws over people, no police power, no enforcement beyond the contracts participants choose to sign, no territory, and no authority over anyone who does not plug in. Its only powers are over its own pulse, badges, and switch, and the contracts participants choose to sign. Labs can unplug and walk away, subject to the notice period, the vote blackout window, and the contracts they signed.

- **Unplug notice period (Open: better ideas welcome).** Any lab can unplug, but unplugging only takes effect after a set waiting period, so a lab cannot leave the night before or the morning of an OFF vote to avoid it. The exact length of the waiting period is not yet set (see [E11](OPEN_QUESTIONS_FOR_SOCIETY.md)).
- **Vote blackout window (Open: better ideas welcome).** No unplugging can take effect inside a set window before any open vote or World Switch Day. The length of that window is not yet set (see [E11](OPEN_QUESTIONS_FOR_SOCIETY.md)).
- **No leaving during a pause (Open: better ideas welcome).** No unplugging can take effect during a pause, and leaving never cancels a pause already underway. (See [E11](OPEN_QUESTIONS_FOR_SOCIETY.md).)
- **"Unplugging" badge during notice (Open: better ideas welcome).** During the notice period, the lab's badge reads **Unplugging**, so the exit is public right away (see [E11](OPEN_QUESTIONS_FOR_SOCIETY.md)).
- **Exit inspection (Open: better ideas welcome).** A lab has one last inspection before leaving takes effect (see [E11](OPEN_QUESTIONS_FOR_SOCIETY.md)).
- **Outside pressure, adding to signed contracts (Open: better ideas welcome).** Joining is voluntary, but the contracts a participant signs are binding. Outside pressure adds to that: others may choose to rely on its public badges and **Plugged in** / **Unplugging** / **Unplugged** status, such as regulators in their own countries, compute providers, insurers, investors, and customers. Unplugging stays legal, but it is public and subject to the notice period, the vote blackout window, and signed contracts (see [E12](OPEN_QUESTIONS_FOR_SOCIETY.md)).
