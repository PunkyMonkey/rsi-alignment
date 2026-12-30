# Project RSI Alignment

A proposed phone setting lets verified people choose whether frontier AI rollouts should continue or pause. Participating providers would need a **24-hour lease** to roll out covered changes.

**Global activation is locked.** The demo and tests use fictional data. Independent review of the AI-assisted implementation is pending.

[Try the demo](#try-the-demo) · [Review the evidence](REVIEW.md) · [Test a provider](INDUSTRY.md) · [Agent instructions](AGENTS.md)

## Handoff to teams with trusted access

If you’re authorized to review this system with AI agents, [check issue #4](https://github.com/PunkyMonkey/rsi-alignment/issues/4) and say which task your team is taking. Run tests in isolation with synthetic data only.

**[Reproduce the disputed case in PR #5](https://github.com/PunkyMonkey/rsi-alignment/pull/5#reproduce-with-synthetic-data).** A credential revocation stalls, and the affected member withdraws their preference first. The test expects the registry to publish the count, but the registry withholds it. Keep it withheld until [independent reviewers](https://github.com/PunkyMonkey/rsi-alignment/pull/5#questions-for-independent-reviewers) decide whether the issuer’s original signed request still establishes eligibility at midnight UTC.

- **Keep internal** — Sensitive findings, operational details, raw logs, keys and personal data belong in approved private channels.
- **Share on GitHub** — A human reviewer on your team must clear each summary, synthetic test or patch before you or your agents post it. If in doubt, keep it internal.

## System overview

[![Verified alerts flow to the public. Each person can change or withdraw one standing preference. Daily counts guide 24-hour industry leases.](assets/rsi-system-overview.svg)](assets/rsi-system-overview.svg)

### Public setting

Choose **ON** to support continued rollout or **OFF** to support a pause. **Withdraw preference** removes your choice. You start with no choice. A preference stays in effect while your verification is current. Alerts work separately.

**At midnight UTC, the latest accepted choice counts.** If your withdrawal is still pending, your previous choice can count. If the registry accepted it but the reply got lost, recovery applies it before the count. A later retry cannot rewrite a closed result. [See both cases](docs/RECOVERY.md#midnight-withdrawals).

### Industry plug-in

Providers check for renewal every six hours. Two consecutive daily counts with participation above 15% of eligible people and at least 60% OFF among active choices stop renewals. Covered rollouts must stop by expiry. Protected services must keep running. [Test the lease](INDUSTRY.md#first-contribution).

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

1. In **Public settings**, select **Try sandbox**. Choose ON or OFF, reload, then withdraw.
2. In **Global activation**, compare the seven sample scenarios.
3. In **Collective result**, preview two counts. Follow **Preview the 24-hour lease** to test expiry.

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

## Contribute

[Contributor guide](CONTRIBUTING.md) · [Architecture](docs/ARCHITECTURE_SPEC.md) · [Verification](docs/VERIFICATION.md) · [Open questions](docs/OPEN_QUESTIONS_FOR_SOCIETY.md) · [GitHub Actions](https://github.com/PunkyMonkey/rsi-alignment/actions/workflows/review.yml) · [MIT license](LICENSE)
