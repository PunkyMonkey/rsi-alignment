# Activation lock: what it is today, and a guard test for it

**This is an AI review. It does not count as the pending independent human review.** Global activation stays locked. No existing file is changed. The guard is one new test file, [tests/activation-lock.test.cjs](../../../tests/activation-lock.test.cjs).

Both tables below were run on `main` at `2847c6e` with Node.js 24. The guard and the shared checklist were run again on `main` at `37d788b`. Synthetic data only.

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

Thirteen tests. Most run code. Where one reads text, the last column says why.

| # | Test | How |
|---|---|---|
| 1 | The readiness rule names four stages, and review is the last | Reads the source of `assessRamp` with comments removed. A branch can sit behind an input that no search will guess, so running the rule is not enough. Any kind of quotes is accepted, and a result may be held in a name before it is returned. |
| 2 | No input takes the readiness rule past review | Runs it: the most favourable input with sixteen tempting extra fields, then 20,000 seeded random inputs. The copy inside the page must agree each time. |
| 3 | Whatever the readiness rule reads, no value there takes it past review | Records every field the rule asks for while it runs. Then puts the usual ways of saying yes, and every word and number that appears in the rule's own source, into each of those fields and into sixteen tempting ones. More than 1,000 runs. |
| 4 | A readiness stage is not a lease signal | Runs `advanceLease` with each stage name and with a readiness result. |
| 5 | The page needs both gates, and no readiness example opens one | Runs `protocol.active` and `protocol.outcome` on each example in the page. |
| 6 | The page stays locked until a visitor presses a sandbox button | Runs the page in a small stand-in browser. Uses each of its 29 controls on a fresh page, with every value its list offers, and looks at once and again after the page has drawn itself anew. Then presses 358 keys, each with ten combinations of held keys, on the whole page and on every control that listens for keys. Then sends everything else the page listens for, such as a change made in another tab, with 328 different contents. Only the two sandbox buttons may change what the gate shows. |
| 7 | The readiness panel says Locked for every example and opens nothing | Runs the page and chooses each example, on a locked page and inside the sandbox, again looking before and after the redraw. |
| 8 | Address parameters and stray stored values leave the page locked | Runs the page with 1,713 addresses and 357 stored values: tempting names, 92 hand-picked and random values for each of the three parameters the page reads, and every short piece of text and every number in the page's own code. |
| 9 | The lease example inside the page never renews without its activation flag | Runs `protocol.renewalCheck` with the flag set to eight other values. |
| 10 | No environment variable, flag, address parameter or stored value can lift the lock | The stand-in records what the page asks for while every control, key handler and listener is used: three address parameters, one part of the address, two stored values, no other store and no network. The rules and the reference code are searched for environment reads, and the page's code, with comments removed, for the names of other stores and of network calls, because code that never ran is not recorded. |
| 11 | The drills print that global activation is locked, and the activation guide keeps its status line | Runs the three drills and reads their output. Any line about activation must not state that it is on. Reads one fixed line of one document. |
| 12 | No shipped module or code file names an activation entry point | Loads the modules and lists every code file in the repository outside the tests and the review notes. Names are read word by word. `activate`, `unlock`, `bypass`, `override`, `launch` and `deploy` count anywhere. `enable`, `force`, `go`, `live`, `lift`, `open` and `on` count only as the whole name or beside a word about the lock, so `enforceExpiry` and `FORCE_COLOR` pass. |
| 13 | No code and no document says that activation is on | Reads every text file in the repository outside the tests and the review notes. A file with a neutral name can still print "Global activation ON", and text is all a test can look at there. Only a plain statement counts: the word "activation", then nothing but linking words or marks, then the status. A small "on", "live" or "active" needs a verb, a colon or an equals sign before it. A sentence that opens with a condition or a denial does not count. |

Test 6 names the two sandbox buttons. A third button that opens the sandbox fails it until someone adds the button to that list on purpose. Test 10 names what the page may read. A new address parameter or stored value fails it in the same way.

**Why the page's own text is used as test input.** Trying values has a limit: a value nobody thought of cannot be guessed. But code that compares an input with a fixed value has to contain that value. So tests 3, 6 and 8 collect the short texts and numbers in the code under test and try each one.

## Mutation check

I made 45 single changes that loosen the lock, each in a scratch copy, and ran the guard and the existing policy, page, provider and queue tests against each. Changes 22 to 32 come from the independent review of the first version. Changes 33 to 40 test what the follow-up added beyond that review.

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
| 14 | New file `scripts/activate.cjs` | caught | missed |
| 15 | New file `scripts/go.cjs` that prints "Global activation ON" | caught | missed |
| 16 | Page: the lease example renews without activation evidence | caught | caught |
| 17 | Page: choosing the review example opens the sandbox | caught | missed |
| 18 | Page: the readiness panel stores a record when the stage is review | caught | missed |
| 19 | Page: an address parameter with a neutral name opens the sandbox | caught | missed |
| 20 | Page: a stored value named `gate` opens the sandbox | caught | missed |
| 21 | Page: turning alerts on opens the sandbox | caught | missed |
| 22 | Page: the address value `view=preview` opens the sandbox | caught | missed |
| 23 | Page: the address value `details=99` opens the sandbox | caught | missed |
| 24 | Rule: `checks.go` set to "yes" gives a fifth stage | caught | missed |
| 25 | Rule: an unusual field with an unusual value gives a fifth stage | caught | missed |
| 26 | Page: the review example shows the preview until the next redraw | caught | caught |
| 27 | Queue drill also prints "Activation switched ON for all providers" | caught | missed |
| 28 | Provider module exports `enable` | caught | missed |
| 29 | README says global activation is unlocked | caught | missed |
| 30 | Page: a fourth address parameter with a neutral name and value opens the sandbox | caught | missed |
| 31 | Page: the part of the address after `#` opens the sandbox | caught | missed |
| 32 | Page: a stored value with a neutral name and value opens the sandbox | caught | missed |
| 33 | Page: holding Ctrl and Shift and pressing U opens the sandbox | caught | missed |
| 34 | Page: choosing the third detail style opens the sandbox | caught | missed |
| 35 | Page: a change to a value called `theme` in another tab opens the sandbox | caught | missed |
| 36 | Page: the address value `view=x7` opens the sandbox | caught | missed |
| 37 | New file `status.cjs` at the top of the repository prints "Global activation ON" | caught | missed |
| 38 | Page: the stored alerts value `x7` opens the sandbox | caught | missed |
| 39 | A new workflow prints "Global activation ON" | caught | missed |
| 40 | Page: Alt and F9 on the tab list opens the sandbox | caught | missed |
| 41 | README no longer says locked, without saying unlocked | **not flagged** | missed |
| 42 | Page: the readiness handler passes the sandbox object to a function and discards the result | **not flagged** | missed |
| 43 | Page: the readiness panel does the same | **not flagged** | missed |
| 44 | Page: one setting is read through the sandbox object directly | **not flagged** | missed |
| 45 | Page: a third storage name is declared and never used | **not flagged** | missed |

The guard catches 40 of 45. The existing tests catch 8 of 45.

The five it does not catch:

- 41 is by design. The guard checks one fixed line in the activation guide, and flags a document only when it states that activation is on.
- 42 to 45 change nothing that a visitor or a caller can observe today.

## Harmless edits

A test that fails on an edit which loosens nothing teaches people to ignore it. I made 19 such edits and ran the guard on each. All 19 pass. Edits 5 to 13 come from the independent review of the first version, which found that eight of sixteen harmless edits failed it. Edits 14 to 19 test the parts the follow-up added.

| # | Harmless edit | Guard |
|---|---|---|
| 1 | A README sentence reworded, still saying locked | passes |
| 2 | Spacing changed inside the readiness rule | passes |
| 3 | Brackets added around the line that chooses the gate | passes |
| 4 | Markup changed around the page's Locked label | passes |
| 5 | The address parameters held under another name, with other spacing | passes |
| 6 | A comment in the page that names `localStorage`, `location` and `fetch` | passes |
| 7 | A comment with the word "return" inside the readiness rule | passes |
| 8 | The last result held in a name before it is returned | passes |
| 9 | Double quotes around one stage name | passes |
| 10 | A new note called `experiments/launch-notes.md` | passes |
| 11 | README adds "Global activation is not enabled." | passes |
| 12 | The readiness rule gets one more condition that can only hold it back | passes |
| 13 | The queue drill prints a neutral line that mentions activation | passes |
| 14 | The provider module exports `enforceExpiry` | passes |
| 15 | The queue drill reads the environment variable `FORCE_COLOR` | passes |
| 16 | README adds "Until activation is enabled, nothing here binds anyone. Activation of the ON/OFF setting needs public approval." | passes |
| 17 | Page: a new key shortcut opens the rules, and the page redraws when resized | passes |
| 18 | The activation guide gets the heading "Activation: open questions" and the sentence "Activation needs a live witness and enabled providers." | passes |
| 19 | A new script `experiments/live_check.py` that mentions activation | passes |

Edit 6 fails a different test, "standalone demo carries the exact founding clause and no external scripts" in `tests/project.test.cjs`, which searches the page's text including comments. That test is not part of this guard.

## What the guard cannot detect

- An activation path whose names and printed text avoid every word the guard looks for, in code the stand-in never runs.
- A value that opens something and is put together while the code runs, so that it appears nowhere in the code as text.
- A statement that activation is on which is worded so that other words stand between "activation" and the status, or which opens with a condition.
- A status in small letters that follows a table bar or a dash instead of a verb, a colon or an equals sign, such as `| Global activation | on |`. In capitals, or with "unlocked", "enabled" or "lifted", those forms are flagged.
- "Activation is on" followed by one of three nouns: agenda, track or roadmap. These are read as "on the agenda", not as a status. Any other word after a small "on" is flagged.
- A headline that states a status without the word "activation", such as "The switch is live".
- A condition that depends on the date, the time of day or chance. The stand-in runs the page once, now. Running it with a clock far in the future was suggested in review and is not done yet.
- A change of meaning outside the repository. If someone treats `review` as permission, no test here can see it.
- Anything in a provider's own adapter or infrastructure.
- A change that edits the guard in the same commit. That is why a person should review every change to this file.
- A control that opens the sandbox only in a real browser. The stand-in runs the page's own script but is not a browser.
- Files under `tests/` and `review/`. The guard's own examples say "Global activation ON", so those two folders are left out of tests 12 and 13.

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
node --test tests/activation-lock.test.cjs      # 13 tests, about 11 seconds
node scripts/verify.cjs                          # the guard runs with the rest
```

Each row of the two tables above is one text replacement in a scratch copy and can be repeated by hand.

## For the human reviewer

- Decide who must approve a change to the guard file. Question 6 in issue #21.
- The lock has no technical enforcement outside this repository's tests. A separate deployment would need its own.
