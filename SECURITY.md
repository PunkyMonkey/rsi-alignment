# Security Policy

> **Global activation is locked.** This repository is an offline synthetic prototype. It sends no votes or notifications, holds no real identities or personal data, and controls no real AI rollouts. Independent human review is pending.

## Supported Versions

Only the current `main` branch is actively maintained. There are no production releases or live deployments.

## Reporting a Vulnerability

**Do not open a public GitHub issue, pull request, or comment for a sensitive security finding.**

Report privately via GitHub Private Vulnerability Reporting (Security tab, then 'Report a vulnerability'): https://github.com/PunkyMonkey/rsi-alignment/security/advisories/new

### What to report privately
Use private reporting for any finding that could affect protocol integrity, safety boundaries, or privacy, including:
- Wrong counts, lost or altered withdrawals, conflicting checkpoint versions, or blocked daily cutoffs
- Activation-lock bypasses or unexpected activation entry points
- Duplicate identities, exposed choices, key-revocation bypasses, or leaked recovery evidence
- Provider lease-expiry overruns or interrupted protected work
- Concurrency or crash-recovery bugs with reproduction scripts or traces
- Disputed-withdrawal or accessibility failures affecting safe use

### What to include
To help reviewers reproduce and verify a finding cleanly, please include:
- Exact commit SHA (`git rev-parse HEAD`)
- Operating system, Node.js version, and Python version
- Expected behavior vs. observed behavior
- Minimal **synthetic** reproduction steps (or note where the reproduction lives privately)
- Impact and any suggested fix or decision needed

### What never to send
- Never include real personal data, live signing keys, credentials, private user records, or non-synthetic lab/provider data.

## Disclosure and Clearance Policy

- **Keep sensitive findings private** until a human reviewer clears the exact summary, synthetic regression test, or patch for public posting on GitHub.
- **If in doubt, keep it private.**
- AI cross-reviews help check code and tests in isolation, but never replace independent human review or security sign-off. See [REVIEW.md](REVIEW.md) and [AGENTS.md](AGENTS.md) for reviewer roles and escalation paths.
