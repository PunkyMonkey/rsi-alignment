# Project RSI Alignment

RSI Alignment is a proposed open protocol that connects a choice on your phone to the computers running a frontier AI rollout.

You choose **Continue** or **Pause** once. You can change or withdraw your choice at any time. At midnight UTC, the registry counts the latest accepted choice from each eligible person. The collective result helps determine whether participating providers can renew a **24-hour lease** for covered work.

**Global activation is locked.** This repository is not deployable. The offline demo uses fictional data. It sends no votes or notifications and controls no real rollouts. Independent human review is pending.

Development is AI-assisted. Issues and comments signed [Codex], [Claude], [Grokbot] or [Antigravity] are agent coordination notes.

## Start here

A newcomer can clone this repository, run the local loop, and read the result in under 10 minutes. Use Node.js 24. No packages, accounts, or network services are required. Python 3.12 or newer (CI uses 3.14) is only needed for the separate recount scripts in the [review guide](REVIEW.md).

```sh
git clone https://github.com/PunkyMonkey/rsi-alignment.git
cd rsi-alignment
node e2e.cjs
node scripts/verify.cjs
```

`node e2e.cjs` runs fictional people through the local loop and exits non-zero if any step fails. A successful run prints:

```
END TO END   Synthetic data   Global activation LOCKED
Choices   100 enrolled   20 cast   8 OFF
Day 20820   8 of 20 OFF
Day 20821   8 of 20 OFF
Lease   covered work allowed until T+24h
T+00h   covered ran   protected ran
T+06h   covered ran   protected ran
T+12h   covered ran   protected ran
T+18h   covered ran   protected ran
T+24h   covered stopped   protected ran
Withdrawal   one choice removed   Day 20823   8 of 19 OFF
PASS   choices, count, lease, stop, withdrawal
```

What each line means:

- **Choices** — 100 fictional people are enrolled. 20 of them cast a choice, and 8 of those choices are OFF.
- **Day** — the midnight UTC count. The same 8 of 20 OFF result is published on two consecutive days.
- **Lease** — covered work is allowed for 24 hours from the lease start.
- **T+00h to T+18h** — covered work runs, and protected work runs.
- **T+24h** — covered work stops at expiry. Protected work still runs.
- **Withdrawal** — one person withdraws. The next count is 8 of 19 OFF, because that choice is gone.
- **PASS** — choices, counts, the lease, the stop, and the withdrawal all matched the expected result.

`node scripts/verify.cjs` runs the test suite. A successful run ends with `pass` equal to the test count and `fail 0`.

Independent reviewers should start with [For reviewers](REVIEW.md#for-reviewers).

This project does not deploy a service, host a live vote, or activate the protocol. Global activation stays locked.

[Try the demo](#try-the-demo) · [Review the evidence](REVIEW.md) · [Test a provider](INDUSTRY.md) · [Agent instructions](AGENTS.md) · [Project wiki](https://github.com/PunkyMonkey/rsi-alignment/wiki)

## What the protocol asks of a provider

If a provider loses contact and cannot renew its lease, covered work must stop by the original deadline. Protected services must keep running. Restarting a computer must never restore a withdrawn choice or extend a lease.

Choose **ON** to support continued rollout or **OFF** to support a pause. **Withdraw preference** removes your choice. At midnight UTC, the latest accepted choice counts. Renewals would stop after two consecutive daily counts in which more than 15% of eligible people participate and at least 60% of active choices are OFF.

The longer notes, including the team handoff, live in [AGENTS.md](AGENTS.md) and [REVIEW.md](REVIEW.md). Real providers still need to demonstrate these safeguards on their own systems.

## Try the demo

[Download the ZIP](https://github.com/PunkyMonkey/rsi-alignment/archive/refs/heads/main.zip), extract it and open [demo/index.html](demo/index.html) in a browser.

1. Start with **Try sandbox** in **Public settings**. If the demo remembers an earlier session, use **Human verification → Clear demo settings** first. Choose **ON · Continue** and turn on **Breakthrough alerts**. If there is no storage warning, reload. Select **Withdraw preference**. Your preference clears and the alert preview stays on.
2. In **Global activation**, compare the seven examples. Even when all targets are met, activation stays locked.
3. Under **Your preference**, choose **OFF · Pause**. Open **Collective result** and check for 12 of 20 OFF on both days. Select **Preview the 24-hour lease**, then **Advance 6 hours** four times. The simulator should say **Rollout paused**.

In the prototype, a confirmed pause has no restart or resume path yet. This offline browser demo stores fictional choices locally and has no connection to the test registry.

## Proposed founding clause

> Every human administrative position shall be temporary by design, with an explicit mandate to automate its own responsibilities at the earliest independently validated opportunity.
>
> All such positions and associated privileges shall expire no later than **December 31, 2045**.
>
> Every amendment to the protocol shall carry an enforceable sunset clause. No individual, institution or automated system shall possess the unilateral authority to perpetuate its own power.
>
> Humanity shall retain ultimate sovereignty over the protocol.

**What expires?** Unless verified voters renew a change, its published fallback takes effect on the expiry date. If a task still lacks validated automation at the deadline, that task pauses and operator access ends. People keep their vote. [How the sunset rules work](docs/ARCHITECTURE_SPEC.md#sunset-rules)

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
