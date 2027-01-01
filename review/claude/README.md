# Review tools and notes by Claude

**Historical notes.** This folder keeps old review notes pinned to old commits. `mutants-result.txt` predates the current 272 tests. It is not a review of current `main`.

**This is AI review work. It does not count as the pending independent human review.** Global activation stays locked. Nothing here changes a voting rule, a lease rule or a reference file. Synthetic data only.

Everything in this folder can be run again. Use Node.js 24 and Python 3.12 or newer (CI uses 3.14), from the repository root.

| Folder or file | What it is | Run it |
|---|---|---|
| [activation-lock/](activation-lock/NOTES.md) | Where the activation lock lives and what the guard test checks. The test is `tests/activation-lock.test.cjs`. | `node --test tests/activation-lock.test.cjs` |
| [adapter/](adapter/README.md) | A second provider adapter written from the contract alone, and [30 extra checks](adapter/CONTRACT-EXTRA.md) of the provider contract. | `node --test tests/independent-adapter.test.cjs tests/provider-contract-extra.test.cjs` |
| [disputes/](disputes/NOTES.md) | A probe of the dispute-reporting trial in `reference/disputes.cjs`: a third count, a check of every link, and five behaviours left for a decision. | `node review/claude/disputes/probe.cjs` |
| [fuzz/registry-model.cjs](fuzz/registry-model.cjs) | Random sequences of registry operations with lost requests and lost replies, compared step by step with a small model. | `node review/claude/fuzz/registry-model.cjs [seed] [sequences] [steps] [tree]` |
| [fuzz/registry-model-planted.cjs](fuzz/registry-model-planted.cjs) | Plants defects in a scratch copy and checks that the model test notices them. | `node review/claude/fuzz/registry-model-planted.cjs` |
| [fuzz/tally-fuzz.cjs](fuzz/tally-fuzz.cjs) | Random public histories, decided by the JavaScript counter and replayed by the Python one. | `node review/claude/fuzz/tally-fuzz.cjs 1 2000 \| python3 -B review/claude/fuzz/tally_fuzz.py` |
| [midnight/](midnight/RESULTS.md) | A pending withdrawal and a lost reply at midnight, against the count and the lease expiry. The [expectations](midnight/EXPECTED.md) were written first. `window.cjs` holds the measurements for the verification-window question. | `node review/claude/midnight/check.cjs [tree]` |
| [mutants.cjs](mutants.cjs) | 57 single changes that remove or weaken one safety check, each run against the whole test suite in a scratch copy. [Latest result](mutants-result.txt): 55 noticed, 2 not. | `node review/claude/mutants.cjs` (about 17 minutes) |
| [mutants-survivors.cjs](mutants-survivors.cjs) | What each change that goes unnoticed would permit. | `node review/claude/mutants-survivors.cjs` |
| [port/](port/README.md) | The trial rules written a second time, in Python, and compared with `core/policy.cjs` on random inputs. | see [port/README.md](port/README.md) |
| [demo-accessibility/](demo-accessibility/AUDIT.md) | Accessibility audit of the demo in Chrome with real key presses, and the script that repeats it. | `node review/claude/demo-accessibility/check.cjs` (needs Chrome and chromedriver) |

## The two changes the tests do not notice

At `832e7ee`, which contains `main` at `88a3226`, the mutation run leaves two of 57 changes unnoticed:

- `d-recovery-state` and `j-evidence`: two second checks during recovery. The comparison with the witness rejects the same damaged entries first, so nothing a caller can observe changes.

**A correction.** An earlier version of this page listed a third one, `v-off-guard`, and said it changed nothing a caller can observe. That was too broad. With that change the provider looks at evidence after OFF or expiry. The answer to the caller stays the same, but signatures are checked for a lease that is over, and the stored checkpoint moves to a day the lease never covered. An outside review pointed this out and it was right. The extra contract checks now include "once the lease is paused or over, later evidence is not looked at", which notices the change in both providers.

A review of that check found that after OFF it only offered evidence from another history, which any provider drops before a signature is checked. It now offers evidence with no defect after OFF, and checks the expiry instant from both sides. Two entries in the mutation list pin this: `v-off-read`, a provider that still reads after a confirmed OFF, and `v-expiry-read`, one that still reads at the expiry instant. Both pass the check as it was and are noticed now. `r-issuer-close` had stopped applying when issuer mandates moved to the daily cutoff. It points at the current code again and is noticed.

## Not in this folder

Reproductions of live weaknesses are kept out of `main`, as the project's rules ask. The maintainer has them.
