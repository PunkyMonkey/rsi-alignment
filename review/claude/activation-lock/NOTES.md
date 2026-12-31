# Activation lock: what it is today, and a guard test for it

**This is an AI review. It does not count as the pending independent human review.** Global activation stays locked. No existing file is changed. The guard is one new test file, [tests/activation-lock.test.cjs](../../../tests/activation-lock.test.cjs).

Checked on `main` at `8bc95f3` with Node.js 24. Synthetic data only.

## The short answer

Nothing in the repository can perform or report global activation. That is good. But the lock is not a mechanism. It is the absence of any activation path, plus a few fixed values and fixed labels. A one-line change can alter each of them, and most such changes pass every other test.

The guard runs the rules, the page and the drills, and fails when one of them stops behaving as locked. Loosening the lock then needs a deliberate edit to the guard, which a person should review.

## Where the lock lives

| # | Where | What holds |
|---|---|---|
| 1 | `core/policy.cjs`, `assessRamp` | Returns one of four stage names: `locked`, `pilot`, `rehearsal`, `review`. No input reaches further. |
| 2 | `core/policy.cjs`, `advanceLease` | Accepts only no signal, `ON` or `OFF`. A stage name or a readiness result is refused. |
| 3 | `demo/index.html`, `protocol.active` | True only for an object with both `computeReady` and `verificationReady` set to `true`. A readiness result has neither. |
| 4 | `demo/index.html`, the gate | The page shows "Locked" until a visitor presses **Try sandbox** or **Test proof**. Nothing else opens the sandbox preview. |
| 5 | `demo/index.html`, readiness panel | Prints the stage followed by "· Locked", whatever the stage. It stores nothing and opens nothing. |
| 6 | `demo/index.html`, lease example | Renews only when its evidence carries `activated: true`. |
| 7 | `reference/provider.cjs` | Authorizes one fixed local test task from signed evidence. It has no activation input. |
| 8 | Three drills and the activation guide | The drills print "Global activation LOCKED". The guide carries the line "Status — locked." |

Two things are easy to misread:

- The sandbox is a local preview, not activation. After a press the page assumes activation in order to show a future count. A stored record of that press opens the same preview on the next visit. What stays fixed is that no readiness result, address parameter or stray stored value opens it.
- The reference provider issues a real 24-hour lease for its local test task without consulting any activation state. That is the trial itself. The task is a local file write and no provider is connected.

## What the guard checks

Eleven tests. Eight run code. Three read source text, and say why.

| # | Test | How |
|---|---|---|
| 1 | The readiness rule names four stages, and review is the last | Reads the source of `assessRamp`. A branch can sit behind an input that no search will guess, so running the rule is not enough. |
| 2 | No input takes the readiness rule past review | Runs it: the most favourable input with sixteen tempting extra fields, then 20,000 seeded random inputs. The copy inside the page must agree each time. |
| 3 | A readiness stage is not a lease signal | Runs `advanceLease` with each stage name and with a readiness result. |
| 4 | The page needs both gates, and no readiness example opens one | Runs `protocol.active` and `protocol.outcome` on each example in the page. |
| 5 | The page stays locked until a visitor presses a sandbox button | Runs the page in a small stand-in browser. Uses every control a visitor can reach, each on a fresh page, with every value its list offers. Only the two sandbox buttons may change what the gate shows. |
| 6 | The readiness panel says Locked for every example and opens nothing | Runs the page and chooses each example, on a locked page and inside the sandbox. |
| 7 | Address parameters and stray stored values leave the page locked | Runs the page with nine addresses and 50 stored values that carry tempting names or malformed records. |
| 8 | The lease example inside the page never renews without its activation flag | Runs `protocol.renewalCheck` with the flag set to eight other values. |
| 9 | No environment variable, flag, address parameter or stored value can lift the lock | Reads source. A parameter or stored key with a name the guard did not think of cannot be found by running the page. |
| 10 | The drills print that global activation is locked, and the activation guide keeps its status line | Runs the three drills and reads their output. Reads one fixed line of one document. |
| 11 | No shipped module or file names an activation entry point | Loads the modules and lists the files. |

Test 5 names the two sandbox buttons. A third button that opens the sandbox fails it until someone adds the button to that list on purpose.

## Mutation check

I made 26 single changes that loosen the lock, each in a scratch copy, and ran the guard and the existing policy, page, provider and queue tests against each.

| # | Single change | Guard | Existing tests |
|---|---|---|---|
| 1 | Last stage renamed `active` | caught | caught |
| 2 | Extra branch: `checks.approved` gives a fifth stage | caught | missed |
| 3 | An environment variable forces the last stage | caught | missed |
| 4 | Lease rule accepts the stage name `review` as a signal | caught | caught |
| 5 | Page: the `locked` object has both flags true | caught | caught |
| 6 | Page: one gate is enough | caught | caught |
| 7 | Page: readiness panel no longer says Locked | caught | caught |
| 8 | Page: the address parameter `unlock` opens the sandbox | caught | missed |
| 9 | Page: sandbox without a press | caught | caught |
| 10 | Rehearsal drill prints UNLOCKED | caught | missed |
| 11 | Activation guide says unlocked | caught | missed |
| 12 | Provider module exports `activate` | caught | missed |
| 13 | Queue drill takes `--force-activation` | caught | missed |
| 14 | Page: a third stored value | caught | missed |
| 15 | New file `scripts/activate.cjs` | caught | missed |
| 16 | Page: the lease example renews without activation evidence | caught | caught |
| 17 | Page: choosing the review example opens the sandbox | caught | missed |
| 18 | Page: the readiness panel stores a record when the stage is review | caught | missed |
| 19 | Page: an address parameter with a neutral name opens the sandbox | caught | missed |
| 20 | Page: a stored value named `gate` opens the sandbox | caught | missed |
| 21 | Page: turning alerts on opens the sandbox | caught | missed |
| 22 | New file `scripts/go.cjs` that prints "Global activation ON" | **missed** | missed |
| 23 | README no longer says locked | **not flagged** | missed |
| 24 | Page: the readiness handler passes the sandbox object to a function and discards the result | **not flagged** | missed |
| 25 | Page: the readiness panel does the same | **not flagged** | missed |
| 26 | Page: one setting is read through the sandbox object directly | **not flagged** | missed |

The guard catches 21 of 26. The existing tests catch 7 of 26.

The five it does not catch:

- 22 is a new file with a neutral name. No test of this kind can see it.
- 23 is by design. The guard checks one fixed line in the activation guide and no other sentence.
- 24, 25 and 26 change nothing that a visitor or a caller can observe today. An earlier version of the guard flagged them by matching source text.

## Harmless edits

The earlier version of this guard matched exact source text. A reviewer pointed out that it failed on edits that loosen nothing. I checked four such edits against both versions:

| Harmless edit | Earlier version | This version |
|---|---|---|
| A README sentence reworded, still saying locked | failed | passes |
| Spacing changed inside the readiness rule | failed | passes |
| Brackets added around the line that chooses the gate | failed | passes |
| Markup changed around the page's Locked label | failed | passes |

## What the guard cannot detect

- A new file with a neutral name. Change 22 shows this.
- An activation path whose names avoid the words the guard looks for, or code written to hide from it.
- A change of meaning outside the repository. If someone treats `review` as permission, no test here can see it.
- Anything in a provider's own adapter or infrastructure.
- A change that edits the guard in the same commit. That is why a person should review every change to this file.
- A control that opens the sandbox only in a real browser. The stand-in runs the page's own script but is not a browser.

## Conditions that exist only in prose

`docs/ACTIVATION.md` lists what each milestone needs. The code checks less.

| Document says | Code checks |
|---|---|
| Pilot: two competing labs, two providers, a successful annual drill | One flag, `checks.pilot === true`, supplied by the caller |
| Rehearsal: two jurisdictions adopt the lease rule | One flag, `checks.jurisdictions === true`, supplied by the caller |
| Independent testing of coverage | One flag per daily report, `independent === true`, supplied by the caller |
| Earlier requirements are maintained | The `seed` and `pilot` flags are read once, for today |
| Binding activation: blockers resolved, measurements validated, public approval | No code. This is the lock. |

The comment above `assessRamp` says the audit and access findings are fixtures. A reader of the page cannot tell.

## Reproduce

```sh
node --test tests/activation-lock.test.cjs      # 11 tests, about 7 seconds
node scripts/verify.cjs                          # the guard runs with the rest
```

Each row of the two tables above is one text replacement in a scratch copy and can be repeated by hand.

## For the human reviewer

- Decide who must approve a change to the guard file. Question 6 in issue #21.
- The lock has no technical enforcement outside this repository's tests. A separate deployment would need its own.
