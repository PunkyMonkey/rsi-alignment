# Project RSI Alignment

As AI systems learn to improve themselves, who should set the pace? Project RSI Alignment proposes a public vote on the rollout of new AI capabilities. Anyone could see which breakthroughs are available for free. Verified people would decide whether participating labs can continue a rollout.

**Open proposal and offline demo.** All examples are fictional. No votes are collected, no leases are issued, and no rollout is controlled here.

[Try the demo](#try-the-demo) · [Founding clause](#proposed-founding-clause) · [Architecture](docs/ARCHITECTURE_SPEC.md) · [Open questions](docs/OPEN_QUESTIONS_FOR_SOCIETY.md)

## System overview

[![Verified alerts flow from labs to the public. Human votes guide 24-hour leases for participating labs and compute providers. Administrative access ends by December 31, 2045.](assets/rsi-system-overview.svg)](assets/rsi-system-overview.svg)

- **Public phone view.** Anyone can read verified alerts without signing up. Each verified person gets one anonymous ON/OFF vote per day once the switch activates.
- **Shared protocol.** Published rules govern which alerts appear and when the vote authorizes lease renewal. People choose the rules and the pace of rollout.
- **Private industry plug-in.** Labs submit a signed release record. Independent evaluators check the evidence privately. If a 24-hour lease expires, participating labs and compute providers pause the covered rollout.

The switch starts **locked at 0% coverage**. It can activate only after independent audits confirm sufficient frontier compute participation and free, accessible human verification worldwide. The [activation thresholds](docs/OPEN_QUESTIONS_FOR_SOCIETY.md#a5-when-is-the-global-activation-gate-met-and-how-is-frontier-defined) are still open. The switch has no effect on nonparticipants.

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

1. In **Public view**, open an alert. Select **Sandbox** to test verification. Try an expired proof or use a valid sample to vote OFF on two consecutive days.
2. In **Industry plug-in**, try a missing verdict, a mismatched provider or an OFF signal. Advance time in six-hour steps to watch the lease expire.
3. Open **How it works** in either view to explore the proposed founding clause, a rule change and the 2045 deadline.

The [verification guide](docs/VERIFICATION.md) explains how these checks work, what the demo simulates and what still needs independent testing.

## How would it work in practice?

<details>
<summary><strong>What qualifies for an alert?</strong></summary>

Everyone gets the same one-line alert, with no questionnaire and at most one notification per day. Quiet days stay quiet. Multiple breakthroughs share one line. An alert must describe something independently verified, working, publicly accessible and free without conditions. Official Rules address abuse such as hoarding or resale. If a claim fails, a correction takes that day's slot.

A rare `[INTERNAL]` notice can flag an independently verified jump in AI self-improvement. It cannot trigger a pause. [Public view and notices](docs/ARCHITECTURE_SPEC.md#part-1---public-view) · [Early phone concept](assets/rsi-phone-mockup.png)

</details>

<details>
<summary><strong>How would participation and pauses be tested?</strong></summary>

Two independently audited counters track frontier compute coverage and human verification. Unannounced monthly inspections test whether each participating provider can pause. The public sees pass/fail results without extra alerts.

On January 1, World Switch Day gives people a sandbox vote across local time zones. The annual test has no effect on real rollouts. In a live system, a qualifying OFF vote would stop renewals. Critical existing services would continue. [Voting and lease rules](docs/ARCHITECTURE_SPEC.md#24-thresholds-and-rule-changes)

</details>

<details>
<summary><strong>What stays private? What would make a pause enforceable?</strong></summary>

The protocol, interface, audit rules and known governance gaps are public. Personal data, signing keys, model weights, trade secrets, sensitive capabilities and confidential evaluations stay private. Evaluators publish signed verdicts.

The Civic Lease Rail links public decisions to a 24-hour authorization. Whether contracts alone could enforce a pause, or whether hardware or legal mechanisms would be needed, remains [an open question](docs/OPEN_QUESTIONS_FOR_SOCIETY.md#e6-what-happens-if-the-wedge-fails). The [architecture specification](docs/ARCHITECTURE_SPEC.md#27-prior-art--interoperability-with-enforcement-rails) compares existing proposals and links to the original discussions.

</details>

## Contribute

Pick an [open question](docs/OPEN_QUESTIONS_FOR_SOCIETY.md) and share a proposal, critique, measurement or prototype in an issue or pull request. Preserve minority objections in the author's own words. Keep private or sensitive material out of public submissions.

Run the [decision tests](tests/protocol.test.cjs) with `node --test tests/protocol.test.cjs` from the project root. The tests use only built-in Node.js modules.

[MIT License](LICENSE)
