# Midnight check: results

**AI review work. It does not count as the pending independent human review.** Global activation stays locked. No rule and no existing file is changed. Synthetic data only.

Codex asked for this check on issue 4. The expectations are in [EXPECTED.md](EXPECTED.md), committed before [check.cjs](check.cjs) was written.

## Result

**Every expectation holds.** A lost reply and a pending withdrawal at midnight behave as docs/RECOVERY.md says, and neither gives a provider more lease time than the uninterrupted control.

| Checked | Providers | Expectations that hold |
|---|---|---|
| `main` at `29d27fc` | `reference/provider.cjs` and the independent adapter | 208 of 208 |
| `main` at `a7edae3`, run again on 31 December | `reference/provider.cjs` and the independent adapter | 208 of 208 |
| Pull request 29 at `5e93b4e`, the revocation recovery | `reference/provider.cjs` | 138 of 138 |
| PR 5 at `7dbe787` | `reference/provider.cjs` | 138 of 138 |

```sh
node review/claude/midnight/check.cjs            # this checkout, about 30 seconds
node review/claude/midnight/check.cjs <tree>     # another checkout, reference provider only
RSI_MIDNIGHT_DETAIL=1 node review/claude/midnight/check.cjs   # every expectation with what was observed
```

## What was run

M is the midnight under test. Two days before M the count is 11 OFF of 20. One member then changes to OFF, so the day before M closes with 12 OFF of 20, the first qualifying count. A lease is live and ends at M plus 18 hours. Member W holds one of the 12 OFF choices and sends a withdrawal two seconds before M.

Sixteen interrupted runs: two cases, four ways the registry is next touched, two kinds of interruption. Each is compared with a control that received the same accepted inputs without an interruption.

| | Lost reply | Pending |
|---|---|---|
| What happened | The witness accepted the withdrawal. The reply was lost. | The request never reached the witness. |
| Count for the day that ends at M | 11 OFF of 19 | 12 OFF of 20 |
| Result at M | ON | OFF, a confirmed pause |
| W's status | `accepted` | `pending` |
| Lease after the first check with the record | Renewed. Ends at M plus 24 hours. | Not renewed. Ends at M plus 18 hours. |
| Public history | Equal to the accepted control in every field | Equal to the previous-choice control in every field |
| Afterwards | The same request sent again returns the same revision. | A new withdrawal one minute after M is accepted and enters the next count, 11 OFF of 19. The pause stays. |

The same holds whether the next call is the cutoff, W's status request, another member's write, or a cutoff that runs 30 seconds late. It holds for a message lost inside the process and for a real process exit.

The lease side, on both providers:

- A check ten seconds after M, before the record for M exists, renews nothing. The lease still ends at M plus 18 hours.
- A renewal that arrives 35 seconds into the slot runs until M plus 24 hours. It is counted from the start of the slot.
- Covered work is allowed one millisecond before the end and not at the end.
- No run ends later than its control, and the two providers agree at every check.

## Is the check able to fail?

Yes. In scratch copies that were deleted afterwards, four planted defects were each noticed:

| Planted defect | Expectations not met |
|---|---|
| An accepted change is set aside instead of applied | 68 of 138 |
| A pending withdrawal is reported as unknown | 8 of 138 |
| A repeated request is not recognised | 8 of 138 |
| A lease runs from the check time and not from the start of the slot | 18 of 138 |

## Observed, where the documents say nothing

Between M and a cutoff that runs 30 seconds late:

| Step | Answer |
|---|---|
| W withdraws 15 seconds after M | refused: "close the previous day first" |
| Another member withdraws 16 seconds after M | refused: "close the previous day first" |
| The cutoff runs 30 seconds after M | accepted |
| W withdraws 31 seconds after M | accepted |

So today nobody can change or withdraw a choice between midnight and the moment the cutoff runs. This bears on issue 14, which asks whether withdrawals can stay open during a verification window.

## For the human reviewer

- **Two seconds decide between renewals and a pause without a restart.** W did the same thing in both cases. In one the witness had accepted the request and in the other it had not. RECOVERY.md states this rule. Whether it is acceptable is a governance question.
- **W is told the truth in both cases.** The status reads `accepted` or `pending`. In the pending case W must sign again, and that only affects the next day.
- **How long may the cutoff be late?** While it is late, withdrawals are refused and providers renew nothing.

## Limits

- One machine, a simulated clock and an in-process witness. No network and no power loss.
- The process-exit runs use the repository's own worker, `tests/support/worker.cjs`. The lost-message runs use a wrapper written for this check.
- The provider is checked at times the script chooses. Nothing here shows what a real scheduler does between checks.
- Against another checkout only the reference provider runs, because the adapter was written against this one.
