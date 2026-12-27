# Project RSI Alignment

> **Open Protocol, Private Secrets.**
> This repository publishes the governance protocol, the public interface, the audit rules, and the known governance loopholes, so that independent cryptographers, security researchers, civil society, and industry can find and fix weaknesses in the open. Hiding governance loopholes only blinds defenders.
>
> It deliberately does **not** publish: dangerous capability details, live signing keys, citizen personal data, lab model weights, trade secrets, or confidential evaluation material. Independent evaluators inspect privately and publish only a signed verdict. Opening the rules ends the information silo; keeping secrets private keeps the system safe.

![Project RSI Alignment Phone Mockup](assets/rsi-phone-mockup.png)

## The vision

A neutral global civic institution for humanity in the era of rapidly advancing AI. It has two faces:

1. **Public View.** Ultra-simple, one-line breakthrough alerts that tell ordinary people what just became available and what it costs, for example "Universal Cancer Cure - $10 Clinic". Behind a single **Details** tap sits as much depth as the reader wants. Beside the alerts sits a real **Proof-of-Personhood ON/OFF switch**: only verified, unique humans can vote, and when verified human consensus turns OFF, participating labs and compute providers actually pause the covered rollout.
2. **Industry / Plug-In Rail (the Civic Lease Rail).** An open, low-friction way for labs and compute providers to plug in. Participants hold short 24-hour operating leases that renew only while verified humans say ON. The rail asks for one small signed record per release and never asks for trade secrets.

The page is always honest about its own reach. Anything not plugged in is shown as not plugged in.

## Status: a proposal, not a live system

This is an open design proposal and a clickable demo. Nothing here is incorporated, signed, or binding. The demo uses illustrative sample data only. The hardest technical, legal, and geopolitical problems are intentionally left open for others to solve: see [Open Questions for Society](docs/OPEN_QUESTIONS_FOR_SOCIETY.md).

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
