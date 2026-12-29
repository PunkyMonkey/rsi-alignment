# Project RSI Alignment

**What if setting the pace of AI rollout were as simple as changing a setting on your phone?**

Choose once. Change your mind or withdraw at any time. No daily check-in. Your preference stays in effect while your verification is current. Participating labs and compute providers still need a **24-hour lease**.

**Prototype only. Global activation is locked.** The phone demo and the engineering tests use fictional data. No real person is verified and no real rollout is controlled.

The code and tests were developed with AI assistance. Independent review is pending.

**[Human review guide](REVIEW.md) · [AI agents and swarms](AGENTS.md)**

[Try the demo](#try-the-demo) · [Industry invitation](INDUSTRY.md) · [Global activation](#when-would-the-switch-count) · [Founding clause](#proposed-founding-clause) · [Architecture](docs/ARCHITECTURE_SPEC.md) · [Open questions](docs/OPEN_QUESTIONS_FOR_SOCIETY.md)

## System overview

[![Verified alerts flow to the public. Each person can change or withdraw one standing preference. Daily counts guide 24-hour industry leases.](assets/rsi-system-overview.svg)](assets/rsi-system-overview.svg)

### One setting, three choices

| Your setting | What counts |
|---|---|
| **ON** | You support continuing the rollout. |
| **OFF** | You support pausing the rollout. |
| **Withdraw preference** | Your choice stops counting. This is also how you start, with neither side selected. |

Each daily count uses your latest valid preference once. Your choice has no renewal deadline of its own. Changing the setting replaces your previous choice. Withdrawal takes effect for future counts as soon as it is accepted. Completed results stay intact.

**Breakthrough alerts are independent.** Anyone can read verified announcements for free, whether or not they participate.

**Industry leases last 24 hours.** Every six hours, providers check for a valid collective ON signal and fresh evidence. If renewals stop, participants pause covered rollouts by lease expiry. One person's setting cannot directly stop or restart a lab.

## When would the switch count?

**The global switch is locked.** No threshold has been validated. The proposed ramp measures the share of frontier computing capacity where independent auditors have witnessed a stop.

| Tested coverage | Next step |
|---|---|
| 0% | Start with isolated tests. |
| 20% | Pilot with at least two competing labs and two providers. |
| 60% for 180 days | Rehearse across providers and jurisdictions. |
| 95% for 180 days, both overall and in the highest tier | Consider independent review only if worldwide access also passes. The switch stays locked. |

The 95% target is a **stress test**. One provider controlling 8% could hold coverage to 92%. The [activation proposal](docs/ACTIVATION.md) explains how to test coverage and free access, who could still be left out and what requires public approval.

## What works today?

| Working local checks | Still needs independent proof |
|---|---|
| Signed credentials, encrypted preferences and withdrawal across competing edits | One real person per entitlement, private recovery and anonymity |
| [Crash recovery](docs/RECOVERY.md) preserves a witnessed withdrawal and an expired lease across restarts | An unconfirmed edit at midnight, power loss and rollback of every copy |
| SQL and JavaScript counts, a Python cross-check of public totals and eight distinct approval signatures | Independent counters, trustworthy keys and resistance to collusion |
| Two local provider processes stop covered test tasks at lease expiry | Enforcement on real infrastructure with critical services protected |
| Signed capacity inventories and tests for missing groups | Accurate global coverage, accessible participation and legitimate thresholds |

The [shared rules](core/policy.cjs) keep counting and lease timing consistent across the phone demo and local trial. The two run separately. [Reproduce the rehearsal and inspect each limitation](REVIEW.md). The [next human decision](REVIEW.md#recovery-handoff) concerns a pending withdrawal at the daily cutoff.

**[Open invitation to labs and compute providers](INDUSTRY.md)** — Can you stop a covered test rollout at lease expiry while a protected service keeps running? We welcome independent tests, alternative implementations and reports of failures.

## Proposed founding clause

> Every human administrative position shall be temporary by design, with an explicit mandate to automate its own responsibilities at the earliest independently validated opportunity.
>
> All such positions and associated privileges shall expire no later than **December 31, 2045**.
>
> Every amendment to the protocol shall carry an enforceable sunset clause. No individual, institution or automated system shall possess the unilateral authority to perpetuate its own power.
>
> Humanity shall retain ultimate sovereignty over the protocol.

**What expires?** Unless verified voters renew a change, its published fallback takes effect on the expiry date. If a task still lacks validated automation at the deadline, that task pauses and operator access ends. People keep their vote. [How the sunset rules work](docs/ARCHITECTURE_SPEC.md#sunset-rules)

## Try the demo

[Download the project ZIP](https://github.com/PunkyMonkey/rsi-alignment/archive/refs/heads/main.zip), extract it and open [`demo/index.html`](demo/index.html) in a browser. The demo runs locally without a server, dependencies or network requests.

1. In **Public settings**, select **Try sandbox**. Choose **ON** or **OFF**, then reload the page. Flip the switch or select **Withdraw preference**.
2. Under **Global activation**, compare the seven trial scenarios. None changes your choice.
3. Open **Collective result** to preview the next two daily counts. Follow **Preview the 24-hour lease** to see what a provider would do.
4. In **Industry plug-in**, try missing activation evidence or an OFF signal. Advance time in six-hour steps.

The browser saves sample settings locally when storage is available. The demo uses a **90-day** verification period as an example. The verification interval for a live system remains open. Under **Human verification**, simulate a lapse or clear the settings. After a lapse, verify and choose again.

The [verification guide](docs/VERIFICATION.md) explains how these checks work, what the demo simulates and what still needs independent testing.

## How would it work in practice?

<details>
<summary><strong>Why a phone setting?</strong></summary>

The inspiration is the simplicity of [Clean Energy Charging on iPhone](https://support.apple.com/en-us/108068). Set a preference and let the system handle routine work. Here, consent always requires an explicit choice. Neither a device maker nor AI can choose for you. People without smartphones need an equally accessible way to set, check and withdraw their preference.

This repository demonstrates the interaction in a browser. It has no native iOS integration.

</details>

<details>
<summary><strong>What qualifies for an alert?</strong></summary>

Everyone gets the same one-line alert, with no questionnaire and at most one notification per day. Quiet days stay quiet. Multiple breakthroughs share one line. An alert must describe something independently verified, working, publicly accessible and free without conditions. Official Rules address abuse such as hoarding or resale. If a claim fails, a correction takes that day's slot.

A rare `[INTERNAL]` notice can flag an independently verified jump in AI self-improvement. It cannot trigger a pause. [Public view and notices](docs/ARCHITECTURE_SPEC.md#part-1---public-view) · [Early phone concept](assets/rsi-phone-mockup.png)

</details>

<details>
<summary><strong>How would participation and pauses be tested?</strong></summary>

Two independently audited measures would show tested industry coverage and access to free verification. Unannounced monthly inspections test whether each participating provider can pause. The public sees pass/fail results without extra alerts.

On January 1, World Switch Day gives people an isolated test of the setting across local time zones. The annual test has no effect on real rollouts. In a live system, two consecutive daily counts with more than 15% participation among eligible verified people and at least 60% OFF among active choices would stop renewals. Critical existing services would continue. [Counting and lease rules](docs/ARCHITECTURE_SPEC.md#24-thresholds-and-rule-changes)

</details>

<details>
<summary><strong>What stays private? What would make a pause enforceable?</strong></summary>

The protocol, interface, audit rules and known governance gaps are public. Personal data, signing keys, model weights, trade secrets, sensitive capabilities and confidential evaluations stay private. Evaluators publish signed verdicts.

The Civic Lease Rail links public decisions to a 24-hour authorization. Whether contracts alone could enforce a pause, or whether hardware or legal mechanisms would be needed, remains [an open question](docs/OPEN_QUESTIONS_FOR_SOCIETY.md#e6-what-happens-if-the-wedge-fails). The [architecture specification](docs/ARCHITECTURE_SPEC.md#27-prior-art--interoperability-with-enforcement-rails) compares existing proposals and links to the original discussions.

</details>

## Contribute

Read the [contributor guide](CONTRIBUTING.md) to see which parts you can replace. Pick an [open question](docs/OPEN_QUESTIONS_FOR_SOCIETY.md) and share a proposal, critique, measurement or prototype in an issue or pull request. Preserve minority objections in the author's own words. Keep private or sensitive material out of public submissions.

Run the local rehearsal with Node.js 24 and cross-check the example totals with Python 3.12. Both use only standard libraries.

```sh
node scripts/verify.cjs
node scripts/rehearse.cjs
node scripts/recovery.cjs
node scripts/interruption.cjs
python3 -B audit/recount.py --example
python3 -B audit/test_recount.py
```

[GitHub Actions](https://github.com/PunkyMonkey/rsi-alignment/actions/workflows/review.yml) runs the checks on changes to main and pull requests. The [engineering and cybersecurity checklist](docs/ACTIVATION.md#engineering-and-cybersecurity-blockers) describes the evidence still missing before deployment.

[MIT License](LICENSE)
