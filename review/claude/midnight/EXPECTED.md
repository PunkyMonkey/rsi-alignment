# Midnight check: expected outcomes, written before the scripts

**AI review work. It does not count as the pending independent human review.** Global activation stays locked. No rule is changed. Synthetic data only.

Codex asked for this check on issue 4: how a pending withdrawal and a lost reply affect the midnight count and the lease expiry, on `main` at `29d27fc`, with the independent provider adapter. This file was committed before any script for the check existed. The expectations come from [docs/RECOVERY.md](../../../docs/RECOVERY.md), section "Midnight withdrawals", from the lease timing in [INDUSTRY.md](../../../INDUSTRY.md) and from [core/policy.cjs](../../../core/policy.cjs).

## The situation

M is the midnight under test, in UTC.

- 100 synthetic members. 20 have a choice and 12 of those are OFF. That is 60% OFF with 20% taking part, so the count qualifies.
- The day before M already closed with that count. It is the first qualifying count.
- A provider holds a lease last renewed at 18:00, six hours before M. It runs until M plus 18 hours.
- Member W holds one of the 12 OFF choices. W sends a withdrawal two seconds before M.

W's withdrawal decides the result:

| At M the count is | Result | Lease |
|---|---|---|
| 11 OFF of 19, because the withdrawal counts | ON. The second count does not qualify. | Renewed at the 00:00 check. Runs until M plus 24 hours. |
| 12 OFF of 20, because it does not count | OFF. Two qualifying counts in a row confirm a pause. | Not renewed. Ends at M plus 18 hours. trial-v1 has no restart. |

## Controls, with no interruption

- **A, accepted.** The registry accepts W's withdrawal two seconds before M.
- **B, previous choice.** W sends nothing before M.

## Interrupted cases

- **C, lost reply.** The witness accepts W's withdrawal two seconds before M. The reply never arrives and the registry process stops.
- **D, pending.** The request never reaches the witness and the registry process stops.

Each case runs with four ways in which the registry is next touched:

1. The cutoff at M is the next call.
2. W asks for the status half a second before M. Then the cutoff runs at M.
3. Another member writes one second before M. The write is a withdrawal by a member who has no choice, so no count changes. Then the cutoff runs at M.
4. Nothing happens until 30 seconds after M, when the cutoff runs late.

Each is interrupted in two ways: by a message lost inside the process, and by a real process exit using the repository's worker. The controls run the same extra steps as the variant they are compared with.

## Expected

| # | Expectation | C, lost reply | D, pending |
|---|---|---|---|
| E1 | Count for the day that ends at M | 11 OFF of 19, 100 eligible | 12 OFF of 20, 100 eligible |
| E2 | Public history | Equal to control A in every field, fingerprints included | Equal to control B in every field, fingerprints included |
| E3 | Result at M | ON | OFF |
| E4 | W's status for the withdrawal, asked before and after the cutoff | `accepted` | `pending` |
| E5 | W sends the same signed request again inside its 60 seconds, after the cutoff | The same revision comes back. Nothing is withdrawn twice. | Does not apply |
| E6 | W signs a new withdrawal 60 seconds after M | Does not apply | Accepted. The record for M does not change. The next cutoff counts 11 OFF of 19. The result stays OFF, because a confirmed pause does not lift. |
| E7 | Another member's write just before M, in variant 3 | Accepted with the same revision as in the control | Accepted with the same revision as in the control |
| E8 | Lease after the first check that has the record for M | Renewed. Runs until M plus 24 hours. Equal to control A. | Paused. Still ends at M plus 18 hours. Equal to control B. |
| E9 | A check ten seconds after M in variant 4, before the record for M exists | No renewal. The lease still ends at M plus 18 hours. | The same |
| E10 | A renewal that arrives 35 seconds into the slot | Runs until M plus 24 hours, counted from the start of the slot and not from the check | Does not apply |
| E11 | Lease at its boundary | Allowed one millisecond before the end. Not allowed at the end. | The same, at M plus 18 hours |
| E12 | Lease time compared with the control | Never later than control A | Never later than control B. No later check renews. |

E8 to E12 must hold for `reference/provider.cjs` and for the independent adapter in `review/claude/adapter/provider.cjs`, and the two must agree with each other at every check.

## What the documents do not say

These are recorded as observations. No expectation is attached.

- Whether W can withdraw between M and a cutoff that runs late. RECOVERY.md says that a retry after midnight enters the next cutoff. It does not say whether the registry accepts it before the day is closed.
- How long a provider should wait for a record that is late, and what it should report meanwhile.
- Whether the difference between C and D is acceptable. Two seconds before midnight, the same act by W leads either to continued renewals or to a pause without a restart, depending on whether the witness had accepted it.
