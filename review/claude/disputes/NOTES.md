# Probe of the dispute-reporting trial

Reviewer tooling for [PR #69](https://github.com/PunkyMonkey/rsi-alignment/pull/69), written against commit `ac7c10c`. The review itself is [on that pull request](https://github.com/PunkyMonkey/rsi-alignment/pull/69#issuecomment-8267333608).

**This is AI review work. It does not count as independent human review.** Synthetic data only. The probe changes no file and is not part of `node scripts/verify.cjs`.

```sh
node review/claude/disputes/probe.cjs
```

It takes about ten seconds with Node.js 24.

## What must hold

The probe exits with 1 if one of these fails.

| Section | Check |
|---|---|
| A | On 250 random days, every published total equals a third count written from [docs/DISPUTES.md](../../../docs/DISPUTES.md) alone. No day is withheld because the module's two counts disagree. Every `tip`, `previous` and `replaces` link is recomputed outside the module. |
| F | 22 malformed packets are ignored and none raises an error. |
| G | Six hours into a live lease, the provider withholds report entries offered as the history, swapped into a valid packet, or appended to one. The expiry does not move. A real renewal still moves it. |
| H | An existing report store cannot be opened as a new one. |

The random days put start, end, cancellation and choice times one or two milliseconds either side of the cutoff.

**Can section A fail?** Yes. I changed both of the module's counts the same way in a scratch copy, so that a choice made exactly at midnight counted for the old day. The two counts still agreed with each other. The probe failed, with 183 of 185 totals matching.

## What it prints for a decision

These are behaviours of the rules as built. None is a wrong count. Whether each is wanted is a governance question, tracked in [issue #21](https://github.com/PunkyMonkey/rsi-alignment/issues/21).

| Section | Behaviour |
|---|---|
| B | Three keepers sign a day and the fourth signs a different version, all within 24 hours of the cutoff. The pause depends on which record arrives first, and a recorded pause stays. |
| C | One keeper who contradicts every second day prevents every pause. 12 qualifying days give 6 verified days and no pause. |
| D | One call with a time 300 days ahead marks 299 days unverifiable. Calls with the true time are then refused until the calendar catches up. |
| E | A day on which all four keepers agree but one issuer is over the 20% limit is published exactly like a day on which nothing arrived. |
| I | An empty snapshot publishes nothing. A call takes about 11 ms after 300 days. A verified day that is contradicted much later is relabelled `unverifiable`, not `disputed`. |

## Output on `ac7c10c`

Node.js 24.24.0 on Linux. The time per call varies by a millisecond or so between runs.

```text
A. random days                                                             250
   verified, and equal to the third count                                  185 of 185
   not published although the third count is within the issuer limit       0
   not published because one issuer holds more than 20%                    65
   chain of tips, previous and replaces links recomputed                   ok
B. three keepers sign day 2, the fourth signs a different day 2, all within 24 hours of its cutoff
   dissent 23 hours after the third receipt: day 2 ends unverifiable, pause true
   dissent 1 hour before the third receipt: day 2 ends unverifiable, pause false
C. 12 qualifying days, one keeper contradicts 6 of them                    verified 6, pause false
D. one reading 300 days ahead                                              299 days marked unverifiable
   the next call with the true time                                        refused: report clock rollback
   late proof for day 2, delivered with the wrong clock                    verified, pause true
E. four keepers agree, one issuer holds 30%                                {"status":"unverifiable","keys":"at,day,previous,replaces,status,tip"}
   no keeper sends anything                                                {"status":"unverifiable","keys":"at,day,previous,replaces,status,tip"}
F. 22 malformed packets, one at a time                                     0 thrown
   then the third good receipt                                             verified (rows had arrived with the first two)
G. provider, six hours into a 24-hour lease
   report entries as the history: withheld, expiry unchanged
   a valid packet with its history swapped for report entries: withheld, expiry unchanged
   a valid packet with report entries appended: withheld, expiry unchanged
   the real renewal, for comparison: renewed, expiry moved six hours
H. create again over an existing store                                     refused: EEXIST
   original still reads                                                    1 entry
I. empty snapshot signed by three keepers                                  nothing published yet
   300 daily calls, average per call                                       10.8 ms
   a verified day contradicted 200 days later                              status unverifiable, replaces a verified entry
Probe finished. A, F, G and H hold. B, C, D, E and I are printed for a decision. Synthetic data only.
```

## Not covered

Power loss, two writers on one store, more than one host and key rotation.
