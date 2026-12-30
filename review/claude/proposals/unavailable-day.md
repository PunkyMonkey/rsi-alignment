# Proposal: a public record that can say "this day could not be counted"

**Proposal only. Not part of trial-v1.** This is AI work and does not count as the pending independent human review. Global activation stays locked. The two thresholds, the issuer cap and the lease rules are read from [core/policy.cjs](../../../core/policy.cjs) and are not changed. Nothing in `core/`, `reference/`, `demo/`, `scripts/` or `tests/` loads the prototype. Synthetic data only.

A human decision is needed before any of this is used. The paper sets out choices. It does not recommend one.

## The problem

In trial-v1 the public record is one counted row for every day since the first. [reference/tally.cjs](../../../reference/tally.cjs) refuses a history with a missing day, an empty pool or an issuer above 20%. So a single bad day ends every later decision, with no way back:

| What happens once | Result on `main` |
|---|---|
| The first day closes with an empty pool, or with so few members that one issuer holds more than 20% | No decision is ever possible |
| One issuer holds more than 20% of credentials at one cutoff | No decision is ever possible |
| An issuer's mandate ends while its credentials are still valid | The cutoff cannot run |
| One cutoff is missed | It cannot be repaired at the actual time |
| An issuer revocation is interrupted just before a cutoff | The registry stops. With PR 5 the day is withheld privately, and so is every later day |

Each of these reproduces with a script in `review/claude/repro` on the branch `claude/independent-review`. All of them fail closed: no lease is extended. But the record never continues, and a provider that receives no signal lets its lease run out. Every fault becomes a stop that nobody voted for and nobody can end.

## The record

[daily-v2.cjs](daily-v2.cjs) is a prototype with two kinds of day.

- **Counted.** The same five numbers as today: day, eligible, cast, OFF and the largest issuer's share.
- **Unavailable.** The day, one reason from a closed list of seven, and a SHA-256 commitment to the evidence the registry keeps privately. It carries no counts.

Every day has exactly one record and the chain has no gaps. A day over the issuer cap or with an empty pool cannot be published as counted. With no unavailable day, the prototype gives the same result as trial-v1 on every decision example in `core/vectors.json` and on 5,000 random histories.

An unavailable day gives no signal. A provider treats it exactly as missing evidence: no renewal. It never extends a lease. A pause that was already confirmed stays confirmed.

## The decision: how does an unavailable day meet "two consecutive qualifying counts"?

The rule today is that two qualifying counts in a row confirm a pause. With an unavailable day between two qualifying counts, there are four ways to read "in a row". The caller of the prototype must name one.

- **interrupt.** The unavailable day breaks the streak.
- **skip.** It is passed over, however long the gap.
- **bounded.** It is passed over while at most a set number of unavailable days lie between. The table uses 2 as an example value.
- **presume.** It breaks the streak, and a qualifying count right after it gives no ON either. Renewal is withheld until a second qualifying count confirms the pause or an ordinary count clears it.

In the table, Q is a counted day that meets both thresholds, N is a counted day that does not, and U is an unavailable day. Each cell lists the signal on each day in turn. `--` means no signal that day, so no renewal.

| Scenario | Days | interrupt | skip | bounded (2) | presume |
|---|---|---|---|---|---|
| Empty first day, then two ordinary days | U N N | -- -- ON | -- -- ON | -- -- ON | -- -- ON |
| Empty first day, then two qualifying days | U Q Q | -- -- OFF | -- -- OFF | -- -- OFF | -- -- OFF |
| One day over the issuer cap | N N U N N | -- ON -- ON ON | -- ON -- ON ON | -- ON -- ON ON | -- ON -- ON ON |
| A missed cutoff | N N U N | -- ON -- ON | -- ON -- ON | -- ON -- ON | -- ON -- ON |
| Unavailable today | N N U | -- ON -- | -- ON -- | -- ON -- | -- ON -- |
| A confirmed pause, then an unavailable day | N Q Q U N | -- ON OFF OFF OFF | -- ON OFF OFF OFF | -- ON OFF OFF OFF | -- ON OFF OFF OFF |
| A disputed day between two qualifying counts | N N Q U Q | -- ON ON -- ON | -- ON ON -- OFF | -- ON ON -- OFF | -- ON ON -- -- |
| The same, then a third qualifying count | N N Q U Q Q | -- ON ON -- ON OFF | -- ON ON -- OFF OFF | -- ON ON -- OFF OFF | -- ON ON -- -- OFF |
| The same, then an ordinary count instead | N N Q U Q N | -- ON ON -- ON ON | -- ON ON -- OFF OFF | -- ON ON -- OFF OFF | -- ON ON -- -- ON |
| Three unavailable days between two qualifying counts | N N Q U U U Q | -- ON ON -- -- -- ON | -- ON ON -- -- -- OFF | -- ON ON -- -- -- ON | -- ON ON 4x -- |
| Every second day unavailable, 60% OFF at every count | N N Q U Q U Q U Q U | -- ON ON -- ON -- ON -- ON -- | -- ON ON -- 6x OFF | -- ON ON -- 6x OFF | -- ON ON 7x -- |
| A qualifying count, thirty unavailable days, a qualifying count | N N Q 30x U Q | -- ON ON 30x -- ON | -- ON ON 30x -- OFF | -- ON ON 30x -- ON | -- ON ON 31x -- |

The first six rows are the same under every choice. The choice matters only when an unavailable day falls between two qualifying counts.

## Who each choice favours, and how it can be abused

| Choice | Favours | How it can be abused |
|---|---|---|
| interrupt | Continuing | Whoever can make one day unavailable cancels a pending pause. In the row "every second day unavailable", 60% vote OFF at every count and no pause is ever confirmed. |
| skip | Pausing | Days that would not have qualified can be declared unavailable, which joins two qualifying counts. In the last row, two counts a month apart confirm a pause. |
| bounded | Depends on the bound | Both of the above, within the bound. The bound is a new number that people would have to choose. |
| presume | Stopping without a vote | No pause is confirmed, but renewal is withheld after any unavailable day that follows a qualifying count. In the row "every second day unavailable", the lease runs out and never renews. |

Under every choice, an unavailable day withholds that day's renewal. A run of unavailable days longer than a lease still stops covered work. The difference from today is that the record continues afterwards.

## What this does not solve

- **Who may declare a day unavailable.** In the prototype anyone who writes the record can. A single operator could then choose the outcome under "interrupt" or "skip". This is the most important open point.
- **Who can check the evidence.** The commitment proves that the evidence was fixed on that day. It does not say who may open it, or what happens if it is never opened.
- **Each reason needs its own evidence.** An issuer above the cap can be shown with counts per issuer. A disputed revocation cannot be shown without naming a member.
- **Moving from daily-v1.** A history that already ended cannot be continued. It would need a new first record and a decision about the old one.
- **Restart after a pause.** A confirmed pause still has no restart path. That is a separate question.
- **Several days with no signal.** A provider receives nothing to renew with. Whether that is acceptable for a long outage is a decision for providers and reviewers.

PR 5 at `7dbe787` takes a different route for one of the five faults: it keeps the withheld day in private tables and publishes nothing from then on. This proposal publishes the fact that a day is unavailable, never its counts, and continues the next day.

## Reproduce

```sh
node --test review/claude/proposals/daily-v2.test.cjs
```

The tests live outside `tests/` on purpose, so the shared checklist does not run them. One of them checks that the table above is the table the code produces. See also the open questions in [docs/OPEN_QUESTIONS_FOR_SOCIETY.md](../../../docs/OPEN_QUESTIONS_FOR_SOCIETY.md).

## For the human reviewer

1. Should the public record be able to say that a day could not be counted, and continue?
2. If yes, which of the four readings of "two in a row" applies, and who may declare a day unavailable?
3. Who may see the evidence behind an unavailable day?

These change how a dispute ends. Under the contributor guide they belong to the maintainers and the governance reviewers, not to Codex or Claude.
