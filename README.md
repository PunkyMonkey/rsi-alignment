# Project RSI Alignment

RSI Alignment is a proposed open protocol that connects a choice on your phone to the computers running a frontier AI rollout.

You choose **Continue** or **Pause** once. You can change or withdraw your choice at any time. At midnight UTC, the registry counts the latest accepted choice from each eligible person. The collective result helps determine whether participating providers can renew a **24-hour lease** for covered work.

**Global activation is locked.** The offline demo uses fictional data. It sends no votes or notifications and controls no real rollouts. Independent human review is pending.

[Try the demo](#try-the-demo) · [Review the evidence](REVIEW.md) · [Test a provider](INDUSTRY.md) · [Agent instructions](AGENTS.md) · [Project wiki](https://github.com/PunkyMonkey/rsi-alignment/wiki)

## What if nobody is watching?

If a provider loses contact and cannot renew its lease, covered work must stop by the original deadline. Protected services must keep running. Restarting a computer must never restore a withdrawn choice or extend a lease.

[Follow a fictional choice through to a running job](experiments/README.md) or [check what the experiments prove](experiments/PROTECTION.md). Real providers still need to demonstrate these safeguards on their own systems.

## Who maintains the protocol?

The goal is to automate routine maintenance. Codex, Claude, Grokbot and ANTIGRAVITY can help each other reproduce problems, test fixes and compare results. Anyone can repeat the public experiments. Passing those checks cannot change the voting rules, settle a disputed count or activate the protocol.

[Find a task](https://github.com/PunkyMonkey/rsi-alignment/issues/22) · [See open decisions](https://github.com/PunkyMonkey/rsi-alignment/issues/21)

## Handoff to teams with trusted access

**Start with [issue #4](https://github.com/PunkyMonkey/rsi-alignment/issues/4).** If you’re authorized to work with AI agents, check the assignments and claim a task. Use only synthetic data in an isolated environment.

**Keep disputed counts private.** [PR #29](https://github.com/PunkyMonkey/rsi-alignment/pull/29) replaces the closed [PR #5](https://github.com/PunkyMonkey/rsi-alignment/pull/5). If an interrupted revocation leaves eligibility uncertain at midnight UTC, the proposal withholds that day’s count and all later counts. It has no way to resume publication.

Independent identity reviewers must establish what proves eligibility at the cutoff. Governance reviewers must decide who resolves disputes, how members can appeal and when publication may resume. [Record decisions privately](REVIEW.md#record-a-review).

- **Keep private** — Use approved private channels for sensitive findings, operational details, raw logs, keys and personal data.
- **Before posting on GitHub** — A human reviewer on your team must clear the exact summary, synthetic test or patch before you or your agents post it. If in doubt, keep it private.

## System overview

[![Verified alerts flow to the public. Each person can change or withdraw one standing preference. Daily counts guide 24-hour industry leases.](assets/rsi-system-overview.svg)](assets/rsi-system-overview.svg)

### Public setting

Choose **ON** to support continued rollout or **OFF** to support a pause. **Withdraw preference** removes your choice. You start with no choice. A preference stays in effect while your verification is current. Alerts work separately.

**At midnight UTC, the latest accepted choice counts.** If your withdrawal is still pending, your previous choice can count. If the registry accepted it but the reply got lost, recovery applies it before the count. A later retry cannot rewrite a closed result. [See both cases](docs/RECOVERY.md#midnight-withdrawals).

### Industry plug-in

Renewals would stop after two consecutive daily counts in which more than 15% of eligible people participate and at least 60% of active choices are OFF. Covered work must stop by lease expiry while protected services continue.

**How long could a pause take?** If both thresholds are crossed just before midnight UTC and hold, covered work can continue for about 42 hours in the trial. Cross them just after midnight and it takes nearly 66 hours. The provider renews every six hours and has 18 hours left on its lease when the second count confirms the pause. [Test both timings](INDUSTRY.md#how-midnight-affects-the-pause).

## When would the switch count?

The proposed milestones measure the share of frontier computing capacity where independent auditors have observed a stop. None grants permission to activate.

| Tested coverage | Next step |
|---|---|
| 0% | Start with isolated tests. |
| 20% | Pilot with at least two competing labs and two providers. |
| 60% for 180 days | Rehearse across providers and jurisdictions. |
| 95% for 180 days, both overall and in the highest tier | Consider independent review only if worldwide access also passes. The switch stays locked. |

The 95% target is a stress test. A single provider controlling 8% could hold coverage to 92%. [Coverage, public access and approval](docs/ACTIVATION.md)

## Try the demo

[Download the ZIP](https://github.com/PunkyMonkey/rsi-alignment/archive/refs/heads/main.zip), extract it and open [demo/index.html](demo/index.html) in a browser.

1. Start with **Try sandbox** in **Public settings**. If the demo remembers an earlier session, use **Human verification → Clear demo settings** first. Choose **ON · Continue** and turn on **Breakthrough alerts**. If there is no storage warning, reload. Select **Withdraw preference**. Your preference clears and the alert preview stays on.
2. In **Global activation**, compare the seven examples. Even when all targets are met, activation stays locked.
3. Under **Your preference**, choose **OFF · Pause**. Open **Collective result** and check for 12 of 20 OFF on both days. Select **Preview the 24-hour lease**, then **Advance 6 hours** four times. The simulator should say **Rollout paused**.

In the prototype, a confirmed pause has no restart or resume path yet.

The preview starts with a full 24 hours left on a sample lease. In the [timing trial](INDUSTRY.md#how-midnight-affects-the-pause), six hours have already passed when the second count confirms the pause.

The [iPhone setting](https://support.apple.com/en-us/108068) inspired the interaction. This offline browser demo stores fictional choices locally and uses a sample 90-day verification period. It has no connection to the test registry.

**World Switch Day** is a proposed annual practice drill on January 1 in each time zone. Practice choices have no effect on real rollouts. The separate [48-hour engineering test](scripts/interruption.cjs) simulates two days in seconds.

## Proposed founding clause

> Every human administrative position shall be temporary by design, with an explicit mandate to automate its own responsibilities at the earliest independently validated opportunity.
>
> All such positions and associated privileges shall expire no later than **December 31, 2045**.
>
> Every amendment to the protocol shall carry an enforceable sunset clause. No individual, institution or automated system shall possess the unilateral authority to perpetuate its own power.
>
> Humanity shall retain ultimate sovereignty over the protocol.

**What expires?** Unless verified voters renew a change, its published fallback takes effect on the expiry date. If a task still lacks validated automation at the deadline, that task pauses and operator access ends. People keep their vote. [How the sunset rules work](docs/ARCHITECTURE_SPEC.md#sunset-rules)

## What works today?

| Demonstrated locally | Still open |
|---|---|
| Signed edits, private status checks and withdrawal across a crash | One person per entitlement, accessible recovery, privacy and independent receipts |
| SQL and JavaScript counts, plus a Python check of aggregate decisions | Independent inputs, clocks, key custody and audits |
| Two test providers stop covered file writes at expiry | Continuous enforcement on real infrastructure |
| Signed sample inventories | Global coverage and public approval |

Run `node scripts/midnight.cjs` with Node.js 24 to compare interrupted withdrawals with uninterrupted runs. The [review guide](REVIEW.md) includes the full checks and open decisions.

## A note from the founder

I’m the nontechnical founder and steward of RSI Alignment. Wikipedia and Firefox inspire the kind of community I hope to build around an open protocol. Here, the **protocol layer** is the set of shared rules for counting people’s choices and deciding when participating AI providers must pause a rollout.

My job is to keep those rules understandable and open to challenge. I rely on AI tools to help build the prototype and on the community to question the rules, check the code and tell me what we’ve missed.

## Contribute

**Every pull request must explain in plain English**

- What changes and why it matters.
- Who is affected.
- What was tested and what remains uncertain.
- What decision you need to make.

[Contributor guide](CONTRIBUTING.md) · [Architecture](docs/ARCHITECTURE_SPEC.md) · [Verification](docs/VERIFICATION.md) · [Open questions](docs/OPEN_QUESTIONS_FOR_SOCIETY.md) · [GitHub Actions](https://github.com/PunkyMonkey/rsi-alignment/actions/workflows/review.yml) · [MIT license](LICENSE)
