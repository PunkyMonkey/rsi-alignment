# Probe of the dispute-reporting trial

Reviewer tooling for the dispute-reporting trial merged in [PR #69](https://github.com/PunkyMonkey/rsi-alignment/pull/69). The review itself is [on that pull request](https://github.com/PunkyMonkey/rsi-alignment/pull/69#issuecomment-8267333608). The probe was re-run on `main` at `cbbd223`.

**This is AI review work. It does not count as independent human review.** Synthetic data only. The probe changes no file and is not part of `node scripts/verify.cjs`.

```sh
node review/claude/disputes/probe.cjs
```

It takes about ten seconds with Node.js 24.

## What must hold

The probe exits with 1 if one of these fails.

| Section | Check |
|---|---|
| A | On 250 random days, every published total equals a third count written from [docs/DISPUTES.md](../../../docs/DISPUTES.md) alone. No day is withheld because the module's two counts disagree. Every `tip`, `previous` and `replaces` link is recomputed outside the module. Start, end, cancellation and choice times each land at cutoff −2, −1, 0, +1 and +2 at least five times. |
| F | 22 malformed packets are ignored and none raises an error. |
| G | Six hours into a live lease, the provider withholds report entries offered as the history, swapped into a valid packet, or appended to one. The expiry does not move. A real renewal still moves it. |
| H | An existing report store cannot be opened as a new one. |

The random days use mulberry32. Each day also includes credentials whose start, end, cancellation or choice time sits one or two milliseconds either side of the cutoff, or exactly on it.

**Can section A fail?** Yes. In a scratch copy I changed both of the module's counts the same way, so that a choice made exactly at midnight counted for the old day. The two counts still agreed with each other. The probe failed, with 3 of 182 totals matching. In a second scratch copy I changed only the JavaScript count the same way. The two counts then disagreed, so those days were withheld. The probe failed, with 179 days unpublished although the third count was within the issuer limit.

## What it prints for a decision

These are behaviours of the rules as built. None is a wrong count. Whether each is wanted is a governance question, tracked in [issue #21](https://github.com/PunkyMonkey/rsi-alignment/issues/21).

| Section | Behaviour |
|---|---|
| B | Three keepers sign a day and the fourth signs a different version, all within 24 hours of the cutoff. The pause depends on which record arrives first, and a recorded pause stays. |
| C | governance question, see #21 |
| D | governance question, see #21 |
| E | A day on which all four keepers agree but one issuer is over the 20% limit is published exactly like a day on which nothing arrived. |
| I | An empty snapshot publishes nothing. A call takes about 9 ms after 300 days. A verified day that is contradicted much later is relabelled `unverifiable`, not `disputed`. |

The report clock only moves forward. Callers must supply a trusted time. One call can move the report forward by at most 366 days. A call with a time ahead of the true time can mark future days unverifiable, and later calls with the true time are refused until that time is reached. That is the rule in [docs/DISPUTES.md](../../../docs/DISPUTES.md).

## Output on `main` at `cbbd223`

Node.js 24.24.0 on Linux. The time per call varies by a millisecond or so between runs.

```text
A. random days                                                             250
   verified, and equal to the third count                                  182 of 182
   not published although the third count is within the issuer limit       0
   not published because one issuer holds more than 20%                    68
   chain of tips, previous and replaces links recomputed                   ok
   cutoff-edge hits (need 5 each)                                          start -2:649 -1:646 0:608 +1:610 +2:969; end -2:564 -1:598 0:588 +1:634 +2:644; cancellation -2:675 -1:713 0:692 +1:678 +2:844; choice -2:1849 -1:2044 0:2353 +1:2462 +2:2873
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
   300 daily calls, average per call                                       8.6 ms
   a verified day contradicted 200 days later                              status unverifiable, replaces a verified entry
Probe finished. A, F, G and H hold. B, C, D, E and I are printed for a decision. Synthetic data only.
```

## Not covered

Power loss, two writers on one store, more than one host and key rotation.
