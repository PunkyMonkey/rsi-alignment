# Project RSI Alignment

> **Open Protocol, Private Secrets.**
> This repository publishes the governance protocol, the public interface, the audit rules, and the known governance loopholes, so that independent cryptographers, security researchers, civil society, and industry can find and fix weaknesses in the open. Hiding governance loopholes only blinds defenders.
>
> It deliberately does **not** publish: dangerous capability details, live signing keys, citizen personal data, lab model weights, trade secrets, or confidential evaluation material. Independent evaluators inspect privately and publish only a signed verdict. Opening the rules ends the information silo; keeping secrets private keeps the system safe.

![Project RSI Alignment Phone Mockup](assets/rsi-phone-mockup.png)

## The vision

An open public-interest protocol for humanity in the era of rapidly advancing AI. It has two faces:

1. **Public View.** Ultra-simple, universal one-line breakthrough alerts—with **zero intake questionnaire** so every human on Earth sees the exact same plain line (illustrative examples: "Universal Cancer Cure - Free (Clinic)", "Clean Water - Free", "Electricity - Free"). Alerts are capped at **max one per day** (quiet days send nothing; multiple breakthroughs in a day bundle into that single line so people feel real acceleration without alert fatigue). Every breakthrough on the pulse must be **independently verified, actually working (no marketing or closed demos), publicly accessible, and free with no strings attached** (paired only with clear, pre-designed anti-abuse terms—such as preventing hoarding or resale of free water or electricity). An audited **`[INTERNAL]`** speedometer alarm appears on that same line only if independent verifiers confirm internal AI self-improvement crossed a hard threshold—it never auto-brakes; humanity's live vote is the speed limit. Behind a single **Details** tap sits as much depth as the reader wants. Beside the alerts sits a real **Proof-of-Personhood ON/OFF switch**: only verified, unique humans can vote, and when verified human consensus turns OFF, participating labs and compute providers actually pause the covered rollout.
2. **Industry / Plug-In Rail (the Civic Lease Rail).** An open, low-friction way for labs and compute providers to plug in. Participants hold short 24-hour operating leases that renew only while verified humans say ON. The rail asks for one small signed record per release and never asks for trade secrets.

The page is always honest about its own reach. Anything not plugged in is shown as not plugged in. **Global activation gate:** the binding ON/OFF switch activates only when frontier AI developers and compute providers are plugged in, and human verification is universal, free, and accessible to all of humanity. The industry side is measured as a share of frontier compute, not as every single lab, so one holdout cannot block activation forever. Verification is open to all of humanity, never a small or single-region club, and neither side can be deadlocked by opt-outs. Both halves are shown on two independently audited public counters: the **Global Plug-In Progress Bar** and a **Verified Humans Plugged In** counter. "Frontier" must be defined so a lab cannot dodge the gate by claiming it is not frontier. The exact shares, formulas, and the definition of "frontier" are open questions (see [Open Questions for Society](docs/OPEN_QUESTIONS_FOR_SOCIETY.md)). People who never sign up or verify still get every free breakthrough on the pulse; verification is only for voting. Until then, the switch stays **visibly locked** beside two bars, each with its own "arms here" line: the **Global Plug-In Progress Bar** (share of frontier compute) and the **Verified Humans Plugged In** counter, each showing progress toward its own threshold (thresholds open; see [Open Questions for Society](docs/OPEN_QUESTIONS_FOR_SOCIETY.md))—no fake drills and no live shadow polls, apart from the clearly labeled annual sandbox test—while the real one-line daily pulse builds public awareness as life-changing advancements arrive. Behind the scenes, plugged-in labs undergo **unannounced monthly sandbox lease inspections** (published as a simple public pass/fail badge, with zero public notifications), and once a year on **World Switch Day (Jan 1 / New Year's Day)** the switch unlocks in sandbox mode across a rolling ~48-hour window covering every local Jan 1 (`UTC+14` to `UTC-12`, one vote per verified human) so the world tests human verification and the 24-hour pause plumbing together.

## Status: a proposal, not a live system

This is an open design proposal and a clickable demo. Nothing here is incorporated, signed, or binding. The demo uses illustrative sample data only. The hardest technical, legal, and geopolitical problems are intentionally left open for others to solve: see [Open Questions for Society](docs/OPEN_QUESTIONS_FOR_SOCIETY.md).

## How This Fits Existing Proposals

Recent public discussions, including on LessWrong, have focused mostly on the *enforcement* side of pacing frontier AI:

- [Cryptographic chip licensing and FlexHEGs](https://www.lesswrong.com/posts/ywrgeAPMn83FxzFBk/how-could-the-us-and-china-verifiably-slow-ai)
- [TEEs for privacy-preserving monitoring in AI governance](https://www.lesswrong.com/posts/kauQxzfS7fT5yHN8C/on-tees-for-privacy-preserving-monitoring-in-ai-governance)
- [Dead-switches as AI safety tools](https://www.lesswrong.com/posts/6zQTpEdEqWpGgcfyZ/dead-switches-as-ai-safety-tools)
- [The "hardwired pause"](https://www.lesswrong.com/posts/jT272BNHFzgAR5u2m/hardwired-pause-should-likely-be-your-favorite-pause-plan)
- [GPU shutdown treaties](https://www.lesswrong.com/posts/hbyZ4enqC9PpBwPuz/shut-it-all-down-is-currently-the-best-option-for-an)
- [California OES shutdown powers](https://www.lesswrong.com/posts/S4epyDcpw9nZrLAxq/how-should-california-oes-use-shutdown-powers)

Meanwhile, [civic-movement proposals](https://www.lesswrong.com/posts/aoqhszdEWqcFWbnda/existential-ai-safety-needs-an-effective-social-movement) point out that technical pause mechanisms still need a legible public mandate.

Project RSI Alignment does not try to replace hardware or statutory enforcement. It focuses on the **civic interface and 24-hour lease-renewal layer** that can sit *above* whatever enforcement rail wins: pledges that labs sign with each other early on, with any enforcement in ordinary courts brought by affected parties; cryptographic chip licenses, FlexHEGs, TEEs, or statutory shutdown powers later. The lease rail is meant to be enforcement-agnostic, and it never asks labs for model weights or trade secrets. Whether a software or contractual layer can carry any binding force on its own, or only as a front-end to hardware or statutory enforcement, is an open question (see [E6](docs/OPEN_QUESTIONS_FOR_SOCIETY.md)).

## Quick start

The demo is a single standalone file with no dependencies and no network calls.

```bash
git clone https://github.com/PunkyMonkey/rsi-alignment.git
cd rsi-alignment
# open demo/index.html in any modern browser
```

Or simply double-click `demo/index.html`. It works on phones and desktops.

What you can try in the demo:

- **Public View:** read the one-line breakthrough cards, tap **Details** and switch the detail style between Bulletin, Two Lanes, and Countdown.
- **Public switch:** verify as a (simulated) human, then flip the switch between ON and OFF and watch the status and lease simulator respond.
- **Coverage preview:** toggle between the honest Day-1 state (0% live, not yet binding) and an illustrative live-coverage preview.
- **Industry / Plug-In View:** run the 24-hour Civic Lease simulator, including the dead-man's-switch lapse, and inspect the minimal plug-in record.

## Repository contents

| Path | What it is |
|---|---|
| [`README.md`](README.md) | This page |
| [`docs/ARCHITECTURE_SPEC.md`](docs/ARCHITECTURE_SPEC.md) | Unified specification of the Public View, the Civic Lease Rail, and the neutral founding coalition |
| [`docs/OPEN_QUESTIONS_FOR_SOCIETY.md`](docs/OPEN_QUESTIONS_FOR_SOCIETY.md) | Swarm guide: the hardest unresolved questions, open for anyone to fork and solve |
| [`demo/index.html`](demo/index.html) | Standalone clickable demo of the Public View and the Industry / Plug-In View |
| [`assets/rsi-phone-mockup.png`](assets/rsi-phone-mockup.png) | Phone mockup of the outward-facing alert and the Public View |
| [`LICENSE`](LICENSE) | MIT License |

## How to contribute

Fork the repository, pick an open question, and open an issue or pull request with a concrete proposal, a critique, or a prototype. Minority objections are welcome and should be kept in the objector's own words. Please keep contributions neutral, and please do not add dangerous capability details, personal data, keys, or confidential material.

## License

[MIT](LICENSE)
