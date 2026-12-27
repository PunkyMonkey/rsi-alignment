# Open Questions for Society - Swarm Guide

Project RSI Alignment is an open proposal. The design in [ARCHITECTURE_SPEC.md](ARCHITECTURE_SPEC.md) is a starting point, not a finished answer. The hardest technical, cryptographic, legal, economic, and geopolitical questions are listed here so that engineers, cryptographers, evaluators, civil society, standards bodies, competition lawyers, and industry can pick them up, fork them, and solve them together.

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
- **Current proposal:** one-line headlines of 60 characters or fewer, with access and price, held back until an independent evaluator verifies the claim.
- **Good answer:** a public, testable definition of "verified breakthrough", and a dispute process for rejected headlines.

### A2. How should the Details drawer adapt to each person?
- **Why it matters:** readers differ. Some want a short bulletin, some want drops separated from safety pauses, some want a countdown to the next unlock.
- **Current proposal:** three detail styles (Bulletin, Two Lanes, Countdown) fed by one verified record, chosen for the reader.
- **Good answer:** evidence on which style helps which readers, accessibility requirements, and a way to adapt without profiling people.

### A3. How do alerts reach people without smartphones?
- **Why it matters:** a civic institution must not exclude people by device.
- **Current proposal:** calm alerts, also delivered by text message or print.
- **Good answer:** an equal-access delivery plan across languages, regions, and devices.

### A4. How should a pause be communicated without causing alarm or fatigue?
- **Why it matters:** alarm-style alerts that ask nothing of the reader train people to ignore them.
- **Current proposal:** calm wording, fixed field order, clear reason and end date.
- **Good answer:** tested notice templates and a closure message when a pause ends.

---

## B. Proof of Personhood

### B1. How do we prove "one real, unique human" without surveillance?
- **Why it matters:** the switch is only legitimate if bots and duplicate accounts cannot vote, and only acceptable if voters are not identified or tracked.
- **Current proposal:** existing credentials (mobile ID, eID, regulated identity checks, in-person civic sign-up), selective and unlinkable disclosure, and a per-day nullifier that blocks double voting without linking votes across days.
- **Good answer:** a privacy proof and implementation that resists credential farms, coercion, and cross-issuer duplicates, with no biometric database.

### B2. How are duplicates across issuers handled?
- **Why it matters:** unlinkable issuers cannot always detect one person holding two credentials.
- **Current proposal:** civic credential priority, random audits of issuers (never users), a published residual duplicate rate, and a 60% supermajority that absorbs bounded overlap.
- **Good answer:** a cross-issuer uniqueness method that preserves unlinkability, or a measured bound on overlap.

### B3. How do people without digital credentials take part?
- **Why it matters:** exclusion would skew the vote toward the already connected.
- **Current proposal:** in-person civic events and limited vouching by verified humans.
- **Good answer:** an inclusion design that is hard to farm and easy to use worldwide.

### B4. How is issuer concentration limited?
- **Why it matters:** if one issuer or country dominates, it can sway the tally.
- **Current proposal:** no issuer above 20% of active credentials; spikes trigger review.
- **Good answer:** rules for measuring and enforcing issuer and regional balance.

---

## C. Binding the Industry: the Civic Lease Rail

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
- **Current proposal:** 24-hour leases renewed every 6 hours while ON; missing signals lapse after a visible grace period.
- **Good answer:** a fault-tolerant renewal protocol with clear grace periods, tested in drills.

### C4. How can outside auditors verify that a pause really happened?
- **Why it matters:** self-reported compliance is not verification.
- **Current proposal:** public transparency logs, external probes of covered endpoints, and aggregate provider telemetry without customer data.
- **Good answer:** audit methods that detect a participant that kept operating during an OFF window.

### C5. Who controls the thresholds?
- **Why it matters:** whoever can move the bar can neutralize the switch.
- **Current proposal:** symmetric 60% OFF to pause and 60% ON to restart, about 15% turnout floor, two consecutive days, and citizen ratification for any threshold change.
- **Good answer:** analysis of turnout floors, regional balance, and ratification procedures.

### C6. What must keep running during a pause?
- **Why it matters:** hospitals and other critical users depend on existing services.
- **Current proposal:** pauses cover new releases and registered frontier capacity; existing critical services, safety evaluation, and monitoring stay operational.
- **Good answer:** a precise, auditable boundary between paused rollouts and protected continuity.

---

## D. Verification and Honest Coverage

### D1. How do we stop theater by paper lease?
- **Minority stress test:** "The most likely death is theater by paper lease." A signed lease that no auditor watched stop can make the coverage strip look real when nothing stops.
- **Current proposal:** no stamp on signature; a stamp only after a witnessed lapse test, repeated at least quarterly, by a rotated auditor the auditee does not pay. Unconfirmed capacity is shown as uncovered.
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
- **Current proposal:** ownerless Swiss foundation and Dutch stichting; labs, compute providers, chip suppliers, and governments barred from seats, funding, and operations; lottery-filled 12-seat council; funding caps of 5% per source and 30% per category.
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
