# Open Questions for Society - Swarm Guide

Start with the [system overview](../README.md#system-overview), [founding clause](../README.md#proposed-founding-clause) and [architecture](ARCHITECTURE_SPEC.md). The [engineering and cybersecurity checklist](ACTIVATION.md#engineering-and-cybersecurity-blockers) describes what the offline demo leaves unsolved and the evidence a real implementation needs.

See the [human review guide](../REVIEW.md) for runnable evidence, unresolved trust assumptions and review priorities. A local check can narrow a question without resolving it worldwide.

**Ground rules for contributions**

- Keep the protocol open and the secrets private. Do not post dangerous capability details, personal data, keys, or confidential evaluation material.
- Prefer concrete proposals, prototypes, measurements, and falsifiable critiques.
- Keep objections in the objector's own words. Minority reports are first-class.
- Stay neutral: proposals should not give any lab, company, or government control of the institution.

Each question lists **why it matters**, the **current proposal**, and **what a good answer looks like**.

---

## A. Public View

### A1. Which breakthroughs qualify for the front card, and who decides?
- **Why it matters:** the front card is the reason ordinary people pay attention. If labs can place marketing claims there, trust collapses.
- **Current proposal:** one-line headlines of 60 characters or fewer, with how to get it and a link to the breakthrough's plain-language Official Rules, held back until an independent evaluator verifies the claim.
- **Good answer:** a public, testable definition of "verified breakthrough", and a dispute process for rejected headlines.

### A2. How should the Details drawer adapt to each person?
- **Why it matters:** readers differ. Some want a short bulletin, some want drops separated from safety pauses, some want a countdown to the next unlock.
- **Current proposal:** three detail styles (Bulletin, Two Lanes, Countdown) fed by one verified record, chosen for the reader.
- **Good answer:** evidence on which style helps which readers, accessibility requirements, and a way to adapt without profiling people.

### A3. How do alerts reach people without smartphones?
- **Why it matters:** the protocol must not exclude people by device.
- **Current proposal:** calm alerts, also delivered by text message or print.
- **Good answer:** an equal-access delivery plan across languages, regions, and devices.

### A4. How should a pause be communicated without causing alarm or fatigue?
- **Why it matters:** alarm-style alerts that ask nothing of the reader train people to ignore them.
- **Current proposal:** calm wording, fixed field order, clear reason and end date.
- **Good answer:** tested notice templates and a closure message when a pause ends.

### A5. When is the global activation gate met, and how is "frontier" defined?
- **Why it matters:** if activation needs every single lab, one holdout can block it forever. If "frontier" is self-declared, a lab can dodge the gate by claiming it is not frontier. If verification reaches only a small or single-region group, the vote is not humanity's.
- **Current proposal.** The [ramp](ACTIVATION.md#proposed-ramp) tests 20%, then 60% and finally a candidate 95% of both overall and highest-tier capacity. Even the last milestone only opens review. A participant with over 5% of either pool could block that target.
- **Open.** Define frontier compute, validate the denominator, set the acceptable uncovered share and agree how to proceed when coverage falls. Who authorizes the first rule before the switch is binding?
- **Good answer:** published thresholds and formulas that third parties can reproduce, with an audit method for both counters.

### A6. Who pays for free breakthroughs?
- **Why it matters:** every breakthrough on the pulse is free with no strings attached, so readers will ask who covers the cost. The answer must not turn into a price, a sign-up, or a catch.
- **Current proposal:** none yet. Breakthroughs stay free, and their Official Rules cover anti-abuse terms only (such as resale, hoarding, or fraud), are drafted and signed off by licensed lawyers in each jurisdiction, and may never restrict who is eligible or require anyone to sign up.
- **Good answer:** a funding model that keeps breakthroughs free for everyone, with no sign-up and no eligibility limits.

### A7. How should corrections, cooling-off, and evaluator rotation work?
- **Why it matters:** if handling a failed headline is left to case-by-case judgment, that discretion can be used to hype or bury a breakthrough.
- **Current proposal:** the retraction rule is always on, with no exceptions: if a verified breakthrough later fails or stops being free, the pulse publishes a plain correction line, which counts as that day's single alert. A cooling-off window (no headline until the breakthrough is actually deployed and free) and evaluator rotation (the same evaluator cannot repeatedly verify the same lab) are a minimum floor. The temporary council can propose stricter rules for voter approval. It cannot weaken the minimum.
- **Good answer:** better strategies, brought in through the open public process, that keep corrections automatic and never weaken the floor.

---

## B. Proof of Personhood

See the [verification guide](VERIFICATION.md#human-verification) for the boundary between simulated checks and evidence a live pilot would need.

### B1. How do we prove "one real, unique human" without surveillance?
- **Why it matters:** the switch is only legitimate if bots and duplicate accounts cannot vote, and only acceptable if voters are not identified or tracked.
- **Current proposal:** accept multiple credential routes, separate identity checks from preference management and count one current instruction per eligible person. Prevent public tracking of a person across daily results.
- **Good answer:** a privacy proof and implementation that resists credential farms, coercion, and cross-issuer duplicates, with no biometric database.

### B2. How are duplicates across issuers handled?
- **Why it matters:** unlinkable issuers cannot always detect one person holding two credentials.
- **Current proposal:** a single active preference across providers and devices. Independent issuer audits must cover recovery and replacements. The [local registry](../reference/registry.cjs) rejects reused tags and keys. Matching different credentials for one human across issuers is unresolved. A supermajority cannot guarantee that duplicate votes are harmless.
- **Good answer:** a cross-issuer uniqueness method that preserves unlinkability, or a measured bound on overlap.

### B3. How do people without digital credentials take part?
- **Why it matters:** exclusion would skew the vote toward the already connected.
- **Current proposal:** in-person civic events and limited vouching by verified humans. Every access route must also support editing, withdrawal and recovery.
- **Good answer:** an inclusion design that is hard to farm and easy to use worldwide.

### B4. How is issuer concentration limited?
- **Why it matters:** if one issuer or country dominates, it can sway the tally.
- **Current proposal:** no issuer above 20% of active credentials; spikes trigger review.
- **Good answer:** rules for measuring and enforcing issuer and regional balance.

### B5. How is verification made universal, free, and accessible to all of humanity?
- **Why it matters:** verification is only for voting, and people who never sign up or verify still get every free breakthrough. But the vote itself must be open to all of humanity, not a small or single-region club, and opt-outs must not be able to deadlock activation.
- **Current proposal.** Test free access in every region and an assisted route without a phone. Try 99% completion worldwide and 95% in each audited group, with any known exclusion blocking review. These [trial targets](ACTIVATION.md#how-to-measure-readiness) measure the ability to participate. Enrollment remains optional.
- **Good answer:** a way to measure and audit how open verification is across regions, languages, and access needs, plus the exact threshold for activation.

### B6. When should verification be renewed?

- **Why it matters.** Daily prompts exclude people who cannot check in often. Indefinite authorization can keep abandoned or compromised preferences active.
- **Current proposal.** Count the preference until the person replaces or withdraws it, or verification lapses. The demo uses 90 days as an illustration. Revalidation after a lapse requires an explicit new choice.
- **Good answer.** Compare renewal intervals, reminders and accessible recovery options. Measure exclusion, stale choices and delays in responding to death, credential revocation or lost devices.

### B7. How can a person withdraw privately across every device?

- **Why it matters.** A delayed edit from an old phone must never restore a withdrawn preference. A publicly visible edit history could identify a participant.
- **Current proposal.** Confirm the latest accepted revision and count it once. Honor withdrawal immediately for future counts and preserve closed results. The reference registry encrypts the choice and rejects outdated edits. Its operator can still link records to identifiers. A current witness detects restored client backups. The [local trial](RECOVERY.md) can finish an accepted withdrawal after a crash. An [unconfirmed withdrawal at midnight](../REVIEW.md#recovery-handoff) can still block a count. Private, distributed withdrawal remains open.
- **Good answer.** Demonstrate concurrent edits, lost confirmations, recovery without the old phone and an update at a cutoff. Show the person that withdrawal succeeded without exposing their choice to others.

### B8. How can people participate without depending on a platform?

- **Why it matters.** An easy phone setting can give a platform undue influence over defaults and access.
- **Current proposal.** Give ON and OFF equal prominence at enrollment. Require explicit consent and keep notifications independent. Offer equivalent access without a smartphone.
- **Good answer.** Test changes and withdrawal with assistive technology, shared devices, intermittent connectivity and in-person support. Measure how well people understand OFF versus withdrawal.

---

## C. Binding the Industry: the Civic Lease Rail

See the [industry invitation](../INDUSTRY.md) for a first contribution and the [provider checks](VERIFICATION.md#private-industry-plug-in) for an example request and a timeline of missed renewals.

### C1. Do frontier labs want a binding external switch at all?
- **Why it matters:** left alone, most actors would prefer a voluntary pledge that leaves them in control. Pausing alone while a rival keeps shipping is a prisoner's dilemma.
- **Current proposal:** symmetric rules for competitors, external chokepoint leverage, and public labelling of anyone not plugged in.
- **Good answer:** incentive designs that make binding participation rational for competitors at the same time.

### C2. How are leases bound at the compute level so relabelling cannot dodge a pause?
- **Why it matters:** a lab could keep a covered capability live under another name, such as a preview, an internal tool, or a partner-branded endpoint.
- **Current proposal:** bind leases to both registered releases and compute-level capacity categories at the provider.
- **Good answer:** a technical definition of capacity categories and registered release families that providers can enforce and auditors can check.

### C3. How is a dead-man's-switch lapse implemented safely?
- **Why it matters:** if the ON signal goes missing, leases must lapse; but false lapses caused by outages would be costly.
- **Current proposal:** 24-hour leases renewed every 6 hours while ON; a missing signal stops renewal. Any grace period ends by current lease expiry.
- **Good answer:** a fault-tolerant renewal protocol with clear grace periods, tested in drills.

### C4. How can outside auditors verify that a pause really happened?
- **Why it matters:** self-reported compliance is not verification.
- **Current proposal:** public transparency logs, external probes of covered endpoints, and aggregate provider telemetry without customer data.
- **Good answer:** audit methods that detect a participant that kept operating during an OFF window.

### C5. Who controls the thresholds?
- **Why it matters:** whoever can move the bar can neutralize the switch.
- **Current proposal:** two consecutive daily counts with participation above 15% in the example and at least 60% of active choices in the relevant direction. Each eligible person can count once at each cutoff. Changing a threshold requires separate ratification. Every amendment has an expiry date and a fallback (see E14).
- **Good answer.** Publish both the eligible verified pool and the broader eligible population. Test the [small-pool problem](ACTIVATION.md#where-a-percentage-fails), stale choices, voluntary withdrawals, outages, regional balance and ratification.

### C6. What must keep running during a pause?
- **Why it matters:** hospitals and other critical users depend on existing services.
- **Current proposal:** pauses cover new releases and registered frontier capacity; existing critical services, safety evaluation, and monitoring stay operational.
- **Good answer:** a precise, auditable boundary between paused rollouts and protected continuity.

---

## D. Verification and Honest Coverage

### D1. How can we prove a lease actually stops a rollout?
- **Minority stress test:** "The most likely death is theater by paper lease." A signed lease that no auditor watched stop can make the coverage strip look real when nothing stops.
- **Current proposal:** no stamp on signature; a stamp only after a witnessed lapse test, repeated monthly without advance notice, by a rotated auditor the auditee does not pay. Unconfirmed capacity is shown as uncovered.
- **Good answer:** a drill protocol, auditor rotation rules, and funding that keeps auditors independent.

### D2. How do we stop coverage selection at the frontier tier?
- **Minority stress test:** "The most dangerous failure is not a corrupt board member. It is coverage selection." Participants could enroll showcase capacity while the most consequential frontier activity stays outside.
- **Current proposal:** independent whole-market accounting, and a separate published coverage measure for the highest frontier compute tier.
- **Good answer:** a credible, independent estimate of total frontier compute, published as a range.

### D3. How are sovereign national-security carve-outs handled?
- **Minority stress test:** governments could exempt next-generation capacity as national-security infrastructure while older products stay plugged in, hollowing out the switch without any contract being breached.
- **Current proposal:** carved-out capacity is removed from the covered figure and shown beside the switch as **SOVEREIGN-EXEMPT - OFF SWITCH DOES NOT APPLY**, plus a firebreak so exempt capacity cannot quietly enter insured commercial markets.
- **Good answer:** verification methods that detect undisclosed carve-outs, and diplomatic paths toward mutual recognition.

### D4. How is the denominator kept honest?
- **Why it matters:** coverage looks better if refusers are left out of the total.
- **Current proposal:** refusers stay in the denominator; the page never shows a share auditors did not measure.
- **Good answer:** a public methodology for the denominator that third parties can reproduce.

---

## E. Neutral Coalition and Governance

### E1. How is the founding coalition kept uncapturable?
- **Why it matters:** a captured institution would be worse than none.
- **Current proposal:** ownerless Swiss foundation and Dutch stichting; labs, compute providers, chip suppliers, and governments barred from seats, funding, and operations; temporary 12-seat council selected by lottery; funding caps of 5% per source and 30% per category.
- **Good answer:** legal review of both structures, and attack analysis of indirect influence through funders, staff, or auditors.

### E2. How is capture by the chokepoint partners themselves prevented?
- **Minority stress test:** "It is capture by the chokepoint partners themselves." A dominant provider, buyer group, or platform could demand quiet exemptions or fork the standard.
- **Current proposal:** every gate replaceable, every exemption fatal; one confirmed unleased delivery during an OFF window strips plugged status automatically.
- **Good answer:** governance rules that keep enforcement partners accountable without giving them control.

### E3. How does the Buyer's Covenant survive competition law?
- **Why it matters:** coordinated buying rules or competitor pauses could be challenged as unlawful collusion.
- **Current proposal:** buyers decide individually, share no price information, and remain free to leave; suppliers sign bilateral contracts with the enforcement body; competition authorities are consulted before activation.
- **Good answer:** a lawful design cleared by competition counsel in major jurisdictions, including a lawful no-substitution clause.

### E4. How is an "equivalent" industry standard judged?
- **Why it matters:** a friendlier industry-run standard with no public OFF switch could be accepted as equivalent, making the institution redundant.
- **Current proposal:** a closed five-part equivalence test written into buyer contracts.
- **Good answer:** a test that is strict enough to block substitutes and open enough to allow compatible rails in rival regions.

### E5. What should Day 1 look like?
- **Why it matters:** launching with a switch that binds nobody can look dishonest; waiting for real coverage can delay public awareness.
- **Current proposal:** launch with the explicit line "Public switch: not yet binding. Coverage: 0%." Alternatives proposed: require a minimum verified electorate before the first lease, or wait until at least one provider has passed a pause drill.
- **Good answer:** a launch plan that is honest, useful, and builds a real verified electorate.

### E6. What happens if the wedge fails?
- **Why it matters:** an institution should not stay "almost binding" forever. There is also real skepticism that software or contractual governance can bind anyone before hardware-enabled mechanisms ([FlexHEGs and cryptographic chip licensing](https://www.lesswrong.com/posts/ywrgeAPMn83FxzFBk/how-could-the-us-and-china-verifiably-slow-ai)) or statutory shutdown powers exist.
- **Current proposal:** if 20% is not live and tested by month 24, the page drops the word "binding". The lease rail is designed to sit above whatever enforcement rail wins, starting with contractual bonds.
- **Good answer:** clear failure criteria and a graceful path to a public-information role, plus a direct answer on sequencing: is a software or contractual standalone wedge worth building first, or does this layer only make sense as a civic front-end to hardware-enabled enforcement (FlexHEGs or cryptographic chip licensing) or statutory shutdown powers?

### E7. How broad should the council lottery pool be? (Open: better ideas welcome)
- **Why it matters:** if the pool is limited to credentialed experts, the lottery can turn into a small club.
- **Current proposal:** published conflict screening, then a lottery. Civic seats are drawn from all verified humans, like citizens' assemblies. How the evaluator, regulator, and technical seats are filled is still open. The protocol never becomes a world government.
- **Good answer:** a broad pool for civic seats, open to all verified humans, that still screens for conflicts of interest, plus a way to fill the other seats without creating a small club.

### E8. What happens if the council cannot reach 8 of 12? (Open: better ideas welcome)
- **Why it matters:** 5 of 12 members can block an 8-of-12 vote, so a minority could stall decisions.
- **Current proposal:** during the transition, 8 of 12 confirm the audited count. The response window for any single tally remains open. A delay cannot extend a mandate or authorize a missing ON signal.
- **Good answer:** a deadline and default rule so stalling cannot freeze decisions, without letting anyone rush a decision past the council.

### E9. How is the council kept a referee, never the holder of the switch? (Open: better ideas welcome)
- **Why it matters:** if the council could set the pace itself, the global vote would stop being the speed limit.
- **Current proposal:** the temporary council oversees inspections, retractions and disputes until each duty transfers or expires. It never holds the switch. Verified preferences set the pace, as stated in the global activation gate.
- **Good answer:** clear limits on council powers, and a way for the public to check that the council stays within them.

### E10. How does the protocol stay clearly not a government? (Open: better ideas welcome)
- **Why it matters:** a global council, binding rules for participants, and enforcement partners can start to look like a world government.
- **Current proposal:** the protocol has no taxes, no laws over people, no police power, no enforcement beyond the contracts participants choose to sign, no territory, and no authority over anyone who does not plug in. Its only powers are over its own pulse, badges, and switch, and the contracts participants choose to sign. Labs can unplug and walk away, subject to the notice period, the vote blackout window, and the contracts they signed.
- **Good answer:** a design, and plain public wording, that keeps these limits real and checkable as the protocol grows.

### E11. How should the notice period, vote blackout window, and exit checks for unplugging work? (Open: better ideas welcome)
- **Why it matters:** if a lab could unplug immediately, it could leave just before an OFF determination and avoid it.
- **Current proposal:** any lab can unplug, but unplugging only takes effect after a set waiting period. No unplugging can take effect inside a published window around a binding decision or World Switch Day. This restriction applies only to organizations. An individual can withdraw at any time. No unplugging can take effect during a pause, and leaving never cancels a pause already underway. During the notice period, the lab's badge reads "Unplugging", so the exit is public right away. A lab has one last inspection before leaving takes effect. The lengths of the waiting period and the blackout window are not yet set.
- **Good answer:** a waiting period and blackout window long enough that a lab cannot use unplugging to avoid an OFF vote or World Switch Day, with an exit that is public and checked, while keeping leaving a real option for every lab.

### E12. How should outside parties use the protocol's public badges and status? (Open: better ideas welcome)
- **Why it matters:** if the protocol forced anyone to comply, it would no longer be voluntary. If labs could unplug without a public record, it would be harder for others to make informed choices.
- **Current proposal:** joining is voluntary, but the contracts a participant signs are binding. Outside pressure adds to that: others may choose to rely on its public badges and Plugged in / Unplugging / Unplugged status, such as regulators in their own countries, compute providers, insurers, investors, and customers. Unplugging stays legal, but it is public and subject to the notice period, the vote blackout window, and signed contracts.
- **Good answer:** an accurate public record that outside parties may choose to rely on independently, while joining stays voluntary, signed contracts stay binding, and unplugging remains legal subject to the notice period, the vote blackout window, and signed contracts.

### E13. Which of the 12 AI aftermath scenarios must this protocol never drift into, and what stops it? (Open: better ideas welcome)
- **Source:** Max Tegmark's 12 scenarios in *Life 3.0*, as summarized by the Future of Life Institute ([AI Aftermath Scenarios](https://futureoflife.org/ai/ai-aftermath-scenarios/)).
- **Why it matters:** if AI referees made the decisions, the protocol could drift toward scenarios such as Benevolent Dictator, Gatekeeper, or Protector God, in which AI runs or steers society, which would be a world government run by AI. Verification that relied on heavy surveillance could drift toward 1984. Whoever controls the switch matters, as the Enslaved God scenario shows.
- **Current proposal:** verified people hold the switch and approve amendments. Software can carry out published rules but cannot choose policy, cast votes or extend its own authority. Labs can unplug under the exit terms.
- **Good answer:** a clear list of the scenarios the protocol must never drift into, and checkable safeguards that keep it away from each one.

### E14. How does a rule expire?

- **Why it matters.** An expiring amendment could restore a rule that has also expired, or change the participation threshold between consecutive daily counts.
- **Current proposal.** Each change names its end date and a fallback. Only a fresh vote can approve a successor. See [Sunset rules](ARCHITECTURE_SPEC.md#sunset-rules).
- **Good answer.** Specify who checks the fallback and when a new version takes effect. Show the result for overlapping amendments, an unfinished vote and a missing fallback.

### E15. How can people verify that an operator has given up control?

- **Why it matters.** A former operator could retain an override, or the replacement could quietly depend on a single vendor.
- **Current proposal.** Transfer each duty as soon as independent tests pass. Remove the corresponding access and record the handover publicly. By December 31, 2045 all remaining administrative privileges expire. A task without validated automation pauses. Voting continues.
- **Good answer.** Demonstrate an early transfer and a failed transfer at the deadline. Show how outsiders check the evidence, challenge an error and verify that neither the operator nor its replacement can extend its own power.

### E16. Which duties could outlast the council?

- **Why it matters.** Contracts, appeals, evaluation and independent audits may still require human judgment after the council retires.
- **Current proposal.** Separate evidence and external legal duties from control over the protocol. Preserve the public vote and existing critical services. A missing mandatory check cannot authorize a new lease.
- **Good answer.** Map the council's duties and signing requirements to validated successors or explicit pause conditions. Test a disputed verdict and a stalled renewal across the deadline. Identify the applicable time standard and any obligations that need an alternative legal structure.

---

## F. Geopolitics and Law

### F1. How can rival blocs participate without submitting to one another?
- **Current proposal:** mutual recognition of rails that pass the same equivalence test.
- **Good answer:** interoperability and recognition mechanisms across jurisdictions.

### F2. When does private contract leverage need to become law?
- **Current proposal:** broad global coverage likely requires domestic statutes or licensing in major compute jurisdictions.
- **Good answer:** model statutory language that preserves neutrality and citizen control.

### F3. What legal remedies make a breach costly?
- **Current proposal:** performance bonds, procurement consequences, and arbitration enforceable under the New York Convention.
- **Good answer:** enforceable remedies that work across borders and cannot be waived by the institution.

---

## How to swarm

1. Fork the repository.
2. Choose a question by its ID (for example, B1 or D3).
3. Open an issue titled with that ID, and add a proposal, critique, prototype, or measurement.
4. Link related questions; many answers depend on each other.

The goal is a design that high-trust society and industry can verify, improve, and eventually run together.
