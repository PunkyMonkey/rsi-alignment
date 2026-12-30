# Activation lock: what it is today, and a guard test for it

**This is an AI review. It does not count as the pending independent human review.** Global activation stays locked. No existing file is changed. The guard is one new test file, [tests/activation-lock.test.cjs](../../../tests/activation-lock.test.cjs).

Checked on `main` at `7c4d438` with Node.js 24. Synthetic data only.

## The short answer

Nothing in the repository can perform or report global activation. That is good. But the lock is not a mechanism. It is the absence of any activation path, plus a few fixed values and fixed labels. A one-line change can alter each of them, and before this guard most such changes passed every test.

The guard pins the present state. Loosening it then fails a test and needs a deliberate edit to the guard, which a person should review.

## Where the lock lives

| # | Where | What holds |
|---|---|---|
| 1 | `core/policy.cjs`, `assessRamp` | Returns one of four stage names: `locked`, `pilot`, `rehearsal`, `review`. No input reaches further. |
| 2 | `core/policy.cjs`, `advanceLease` | Accepts only no signal, `ON` or `OFF`. A stage name or a readiness result is refused. |
| 3 | `demo/index.html`, `protocol.active` | True only for an object with both `computeReady` and `verificationReady` set to `true`. A readiness result has neither. |
| 4 | `demo/index.html`, two fixed objects | `sandbox` has both flags true and `locked` has both false. Nothing assigns to either. |
| 5 | `demo/index.html`, one line | The page uses `locked` until the visitor presses **Try sandbox**, and `sandbox` afterwards. |
| 6 | `demo/index.html`, readiness panel | Prints the stage followed by the fixed text "· Locked", whatever the stage. It touches nothing else. |
| 7 | `reference/provider.cjs` | Authorizes one fixed local test task from signed evidence. It has no activation input. |
| 8 | Three drills and five documents | Fixed words say that global activation is locked. Nothing computes them. |

Two things are easy to misread:

- `protocol.active()` is not always false in the page. After **Try sandbox** the page passes it the fixed `sandbox` object, for which it returns true. This is the documented design: the sandbox assumes activation to preview a future count. What stays fixed is that no readiness result reaches those flags.
- The reference provider issues a real 24-hour lease for its local test task without consulting any activation state. That is the trial itself. The task is a local file write and no provider is connected.

## What the guard checks

Eight tests. Each line names the test and what would make it fail.

1. **The readiness rule names four stages, and review is the last.** Reads the source of `assessRamp`. Fails if a result is built from anything other than those four names, or if the function returns without `result()`.
2. **No input takes the readiness rule past review.** The most favourable input possible, with sixteen tempting extra fields set, gives `review`. Then 20,000 seeded random inputs around every threshold, with malformed values. The copy inside the page must give the same answer each time. The search must reach every stage at least 100 times.
3. **A readiness stage is not a lease signal.** `advanceLease` refuses each stage name and a readiness result, while a valid `ON` issues a lease.
4. **The page needs both gates, and no readiness example opens one.** For each of the seven examples in the page.
5. **The page uses its sandbox only after an explicit press, and the readiness panel cannot reach it.** Pins the two fixed objects, the one line that chooses between them, the three places that pass `sandbox` directly, and the "· Locked" text.
6. **No environment variable, flag, address parameter or stored value can lift the lock.** The rules, the reference code and the page read no environment. Drill options must not be named after a way to lift the lock. The page reads three address parameters and two stored values, and makes no network call.
7. **Drills and documents still say that global activation is locked.**
8. **No shipped module or file names an activation entry point.**

Tests 5 to 8 compare text. They are tripwires, not proofs.

## Mutation check

I made 21 single changes that loosen the lock, each in a scratch copy, and ran the guard and the existing policy, page, provider and queue tests against each.

| # | Single change | Guard | Existing tests |
|---|---|---|---|
| 1 | Last stage renamed `active` | caught | caught |
| 2 | Extra branch: `checks.approved` gives a fifth stage | caught | missed |
| 3 | An environment variable forces the last stage | caught | missed |
| 4 | Lease rule accepts the stage name `review` as a signal | caught | caught |
| 5 | Page: the `locked` object has both flags true | caught | caught |
| 6 | Page: one gate is enough | caught | caught |
| 7 | Page: readiness panel no longer says Locked | caught | caught |
| 8 | Page: an address parameter opens the sandbox gate | caught | missed |
| 9 | Page: the readiness handler uses the sandbox gate | caught | missed |
| 10 | Page: `renderRamp` uses the sandbox gate | caught | missed |
| 11 | Page: sandbox without a press | caught | caught |
| 12 | Rehearsal drill prints UNLOCKED | caught | missed |
| 13 | Activation guide says unlocked | caught | missed |
| 14 | Provider module exports `activate` | caught | missed |
| 15 | Queue drill takes `--force-activation` | caught | missed |
| 16 | Page: a third stored value | caught | missed |
| 17 | New file `scripts/activate.cjs` | caught | missed |
| 18 | New file `scripts/go.cjs` that prints "Global activation ON" | **missed** | missed |
| 19 | Page: the simulated lease renews without activation evidence | **missed** | caught |
| 20 | Page: settings read through the sandbox gate directly | caught | missed |
| 21 | README no longer says locked | caught | missed |

The guard catches 19 of 21. The existing tests catch 7 of 21. Only change 18 passes both.

## What the guard cannot detect

- A new file with a neutral name. Change 18 shows this.
- An activation path whose names avoid the words the guard looks for, or code written to hide from a text search.
- A change of meaning outside the repository. If someone treats `review` as permission, no test here can see it.
- Anything in a provider's own adapter or infrastructure.
- A change that edits the guard in the same commit. That is why a person should review every change to this file.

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
node --test tests/activation-lock.test.cjs      # 8 tests, about 2 seconds
node scripts/verify.cjs                          # the guard runs with the rest
```

On `7c4d438` the full checklist passes with the guard present: 129 tests. The mutation runner is a shell script kept outside the repository. Each row above is one text replacement and can be repeated by hand.

## For the human reviewer

- Decide whether a guard of this kind belongs in `tests/`. It will fail when someone rewords a document or adds a stored value to the page. That is its purpose, and it is also a cost.
- Decide who must approve a change to the guard file.
- The lock has no technical enforcement outside this repository's tests. A separate deployment would need its own.
