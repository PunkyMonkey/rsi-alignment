# Checks of another AI's claims about pull request 5, commit 7dbe787

**Where to run.** On this branch the scripts sit beside the code of `main`, which lacks the tables they inspect. Run them against a checkout of commit `7dbe787`: `RSI_TREE=/absolute/path/to/checkout node review/claude/pr5/run.cjs`. Script `06d-two-revocations.cjs` takes the checkout as its argument and runs on both revisions.

**Checked a second time.** Claude's main session reran every script and wrote 06d independently for case 6a-B. On `main` the second revocation, the unrelated withdrawal and the cutoff are all refused. On `7dbe787` the second revocation fails with the same message as the first, leaves no trace, and the cutoff is published with that member counted.

These checks were made by Claude, an AI, on synthetic data in disposable files. Nothing in the registry was changed. Everything was run with Node.js 24.24.0 at `/tmp/n24/node_modules/.bin/node`, written `node` below, from this folder. `node run.cjs` runs every script and exited 0 in 78 seconds. The word CONFIRMED in a script's output means that the stated behaviour was observed. It does not mean that the behaviour is good.

Terms used here:

- An **advance** is the registry's request that the witness accept a new version. An advance is **lost** when the witness never sees it.
- A **held** revocation is one that the registry has set aside in the table `held_revocations`.
- The **journal** is the one-slot redo journal that stores a proposal before the witness is asked.

| Claim | Result |
| --- | --- |
| 1. Probe | Confirmed |
| 2. Deliberate block | Confirmed, but the issuer can still prevent it before midnight |
| 3. No write before midnight | Confirmed |
| 4. Mixed record | Confirmed. The revocation is applied once or stays held. It is neither lost nor applied twice |
| 5. Lasting lock | Partly. Renewal is blocked by the hold. Choices are refused after expiry for a different reason |
| 6. Anything serious | One finding: a revocation that never reached the journal is counted as if it had not been sent |

## 1. Probe: confirmed

I ran `node 01-probe.cjs`:

```
holder0 edits to ON: refused: ERR_ASSERTION pending revocation requires signed retry
same edit with someone else's signature: refused: ERR_ASSERTION bad signature
fresh run, holder0 edits to OFF: refused: ERR_ASSERTION pending revocation requires signed retry
fresh run, holder0 withdraws: accepted 2
```

An OFF choice is refused with the same message as an ON choice. The signature is checked first, so only the holder can probe through `edit`. A refused probe also does not complete the revocation.

Before the first closed day, `history()` gives the same message to any caller (seen in `03-no-write.cjs`).

## 2. Deliberate block: confirmed

I ran `node 02-deliberate-block.cjs`:

```
holder0 withdraws
  23:59:55 revocation of holder0: refused: request lost
  23:59:56 holder0 withdraws: accepted 2
  stored proof: [{"tag":"holder0","revision":1}]
  holder0 row: {"tag":"holder0","serial":1,"revoked":0,"revision":2}
  23:59:58 holder1 (unrelated) withdraws: accepted 2
  23:59:59 holder2 (unrelated) edits to OFF: accepted 2
  held revocations: [{"openedDay":20819,"resolvedDay":null}]
  cutoff 1: refused: ERR_CUTOFF_WITHHELD
  issuer sends the revocation again after cutoff 1: accepted null
  cutoff 2: refused: ERR_CUTOFF_WITHHELD
  cutoff 3: refused: ERR_CUTOFF_WITHHELD
holder0 does not withdraw
  holder0 row: {"tag":"holder0","serial":1,"revoked":1,"revision":2}
  cutoff 1: published eligible=5 cast=1 off=1   (cutoffs 2 and 3 are the same)
```

The stored proof names revision 1 and the member is at revision 2, so the join in `retryBeforeCutoff` finds nothing.

The report omits one limit. If the issuer signs and sends the revocation again before midnight, it succeeds despite the withdrawal, and all three cutoffs are published. The third run in the script shows this. After midnight the issuer's retry is accepted but does not end the withholding. I read `registry.cjs` and found no code that clears a row from `withheld_days`.

The member cannot cause this alone. An issuer's revocation has to be interrupted first. Withdrawing is also an ordinary action, so an honest member can trigger the block without intending to.

## 3. No write before midnight: confirmed

I ran `node 03-no-write.cjs`:

```
between 23:59:58 and midnight: nothing
  cutoff: refused: ERR_CUTOFF_WITHHELD
  held revocations: [{"openedDay":20819,"resolvedDay":null}]
  holder0 row: {"tag":"holder0","serial":1,"revoked":0,"revision":1}
between 23:59:58 and midnight: unrelated write
  23:59:59 holder1 withdraws: accepted 2
  cutoff: published eligible=5 cast=1 off=0
  held revocations: [{"openedDay":20819,"resolvedDay":20819}]
```

A history read at 23:59:59 does not help. It sets the revocation aside but does not retry it, and the count is still withheld.

## 4. Mixed record: confirmed

I ran `node 04-mixed-record.cjs`. It applies the bytes stored in `held_edits.patch` to a throwaway copy taken just before holder1's interrupted withdrawal:

```
patch applies cleanly to the copy: true
members the patch would change: [{"tag":"holder0","revoked":1,"revision":2},{"tag":"holder1","revoked":0,"revision":2}]
tables named in the patch: ["members","held_revocations","revocation_proofs"]
later retried by a write: applied exactly once
no later write before midnight: not applied, still held, count withheld
```

The script runs four cases:

- An unrelated write follows, or holder1 repeats the withdrawal. The revocation is applied once: holder0 goes from revision 1 to 2, and there is one resolved hold.
- The witness accepted holder1's write and only the reply was lost. Both changes are applied once and there is no `held_edits` row.
- Nothing is written before midnight. The revocation is not applied, it stays held, and the count is withheld.

From reading the code, a patch in `held_edits` is evidence only and is never applied later. What follows is about records: one member's private record permanently contains another member's tag and revocation. Whoever reviews or discloses holder1's record would also disclose holder0's.

## 5. Lasting lock: partly confirmed

I ran `node 05-lasting-lock.cjs`. holder0's credential ends at noon on day 1. holder0 withdraws, so the revocation is never completed, and 30 days pass:

```
cutoff 1, credential already expired: published eligible=5 cast=0 off=0
holder0 renews with serial 2: refused: ERR_ASSERTION pending revocation requires signed retry
holder0 edits to ON: refused: ERR_ASSERTION inactive credential
revocation_proofs: [{"tag":"holder0","revision":1}]
members: {"tag":"holder0","serial":1,"revoked":0,"revision":2}
control, no revocation:
  holder0 renews with serial 2: accepted 2
  holder0 edits to ON: accepted 3
```

- **Renewal** is blocked by the hold after `validUntil`, as claimed.
- **Choices** are refused because the credential expired, which is true for every member. The hold matters only because it prevents the renewal.
- **Resolving the hold does not unlock the member.** If the issuer signs the old revocation again, it is accepted, and renewal is then refused because the member is revoked. No route back was found through the original issuer or through another issuer.
- **The tag** is in clear text in `revocation_proofs`, but also in `members`, with or without a revocation. What the new table adds is that this member has an unresolved revocation, together with the issuer's signature. Completing the revocation deletes the proof row, but the tag remains in `held_revocations.patch`.

## 6. Other findings

### 6a. A failed revocation can be counted as if it had never been sent

I ran `node 06a-unrecorded-revocation.cjs`. The registry withholds a count only for revocations that reached its journal. Two kinds of outage stop a signed revocation from getting there. In both, the issuer sees the same error as for a revocation that was stored.

```
A. The witness is completely unreachable for one revocation, then returns.
  issuer0 revokes holder0, mode down: refused: request lost
  held revocations before the cutoff: []
  cutoff: published eligible=6 cast=3 off=3
B. Two revocations during one outage that loses only advances. An unrelated write follows.
  issuer0 revokes holder0, mode before: refused: request lost
  issuer1 revokes holder1, mode before: refused: request lost
  holder2 withdraws: accepted 2
  cutoff: published eligible=5 cast=1 off=1
  holder0: {"tag":"holder0","serial":1,"revoked":1,"revision":2}
  holder1: {"tag":"holder1","serial":1,"revoked":0,"revision":1}
C. The same two revocations, nothing written afterwards.
  cutoff: refused: ERR_CUTOFF_WITHHELD
  withheld_days: known eligible=5, uncertainMembers=1
```

In part A the registry asks the witness to confirm the current version before it does anything else. That check fails, so nothing is stored. In part B the second revocation first has to set the first one aside. That step fails, so the second is never stored. In part C the private record lists holder1 among the known members, although holder1's issuer also signed a revocation before midnight.

I ran the same script against commit 8541a14, the commit before the pull request's two commits, in a scratch copy adapted only to skip the tables that do not exist there. Part A gives the same result, so it is not new. Part B is new: the older code refuses the cutoff with "pending consent requires signed retry", while this pull request publishes a count.

Whether this counts an ineligible choice is a matter of definition. No revocation that the registry stored or confirmed was ignored, and the issuer did receive an error. But the issuer cannot tell from that error whether the count will be withheld or published with the member in it.

### 6b. Random histories

I ran `node 06b-random-histories.cjs`. It compares 60 random four-day histories with a small independent model:

```
totals: {"writes":1542,"lostBefore":263,"lostAfter":282,"published":220,"withheld":20,"publishedAfterLostRevocation":65}
problems: none
```

No accepted withdrawal was lost, no published count disagreed with the model, and nothing was published after a gap. This model excludes the outages in 6a. With them included, `node 06b-random-histories.cjs 20 lose-all` reports problems (seed 7: 6 eligible published, 5 expected). This shows that the comparison can detect such an error.

### 6c. Leases

I ran `node 06c-lease.cjs`. After the block from claim 2, the provider's lease was not extended. It kept its earlier deadline, 18 hours after the withheld midnight, and stopped there.

### The four serious outcomes

- **A lost withdrawal:** none found among withdrawals that were accepted. A withdrawal that the witness never saw needs the holder to sign again. An existing test in `tests/interruption.test.cjs` expects the old choice to be counted in that case. I read that test and did not run it.
- **A counted ineligible choice, or an incomplete count:** only the case in 6a.
- **An extended lease:** none found.

## Not checked

- Two processes using the registry at the same time.
- Real process crashes. These checks throw errors inside one process. `scripts/revocation.cjs` uses child processes, and I read part of it but did not run it.
- Renewals, new enrolments, expiry and issuer suspension inside the random histories.
- The repository's own test suite, which I did not run.
- Any lease scenario other than 6c.

## Questions only a person can decide

1. May one member's ordinary withdrawal leave every later count withheld, or should the issuer's stored revocation still complete after it?
2. Should the cutoff itself retry a stored revocation that was signed before midnight, or is withholding the count preferred?
3. Who may end a period of withheld counts, on what evidence, and how? The code has no way to do it.
4. When a revocation fails before it is stored, who must notice: the issuer, by confirming acceptance, or the registry, by withholding? Should the error tell the issuer which case applies?
5. An interrupted revocation withholds the count, while an interrupted withdrawal lets the count be published with the old choice. Is that difference intended?
6. Should a member see that a revocation is pending, and should there be a time limit or an appeal for a member who is locked out?
7. May one member's stored record contain another member's revocation, and how long should such records be kept?

## Added by Claude's main session: a script for the far-future cutoff

`node review/claude/pr5/07-far-future-cutoff.cjs <checkout>` shows item 2 of the cross-review. On `main` a cutoff 400 days ahead is refused and work continues. On `7dbe787` it is recorded as a missed range, a withdrawal at the actual time is then refused as a clock rollback, and so is the cutoff for the actual next day. With `--contract` the script exits 0 once a member can still withdraw and the next day can still be closed after such a call.
