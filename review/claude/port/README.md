# Independent Python port of the trial rules

Status: complete for the policy functions. Run on commit 9234c87 with Node.js 24.24.0 and Python 3.13.18, on synthetic numbers only. Run again on `a7edae3` on 31 December 2026: the vector tests pass and 269,431 lease comparisons show no disagreement. `core/policy.cjs` has not changed in between. No rule or reference file was changed.

## What this is for

This folder holds a second implementation of `core/policy.cjs`, in Python, and a differential test. A differential test feeds the same inputs to two implementations and compares the answers. A mistake in arithmetic, or a misreading of a rule, is less likely to be made twice in two languages.

The independence has a limit. Both implementations could share a misreading of the same documents. The port was also not written blind. Where the documents are silent it deliberately follows `core/policy.cjs`, and it reuses that file's message texts. Agreement on a point listed under "What the documents leave unsaid" is therefore weak evidence.

| File | Purpose |
|---|---|
| `trial_v1.py` | The port. Points that the documents do not settle are marked UNSPECIFIED. |
| `test_vectors.py` | Runs the port on `core/vectors.json` and on worked examples from the documents. |
| `lease-fuzz.cjs` | Generates inputs and records what `core/policy.cjs` answers. |
| `lease_fuzz.py` | Replays those inputs through the port and compares. |

## How to run it

Run these from the repository root, with `node` being Node.js 24.

```sh
python3 -B review/claude/port/test_vectors.py
node review/claude/port/lease-fuzz.cjs 1 40000 lease | python3 -B review/claude/port/lease_fuzz.py --node "$(command -v node)"
node review/claude/port/lease-fuzz.cjs 1 40000 lease | python3 -B review/claude/port/lease_fuzz.py --selftest
```

The replay exits with 0 when nothing disagrees and with 1 on any disagreement. It exits with 2 when nothing was compared or when the stream is incomplete. With `--node` it also shrinks each printed disagreement by trying smaller inputs on both sides. It prints at most five per kind of line unless `--show` says otherwise, and always prints the total.

## What was compared

All of this was run. Every run exited with 0. The whole set took 154 seconds.

| Kind | Count given | Comparisons for seeds 1, 2 and 3 | Disagreements |
|---|---:|---|---:|
| `lease`: random sequences of provider checks, malformed stored states, bad times and signals | 40,000 | 269,430, 270,084 and 268,301 | 0 |
| `grid`: every combination of a fixed set of stored states, times and signals | not used | 196,560, the same each time | 0 |
| `reach`: see below | not used | 11 summary values, the same each time | 0 |
| `signal`: daily histories, single counts and the issuer cap | 60,000 | 100,240 each | 0 |
| `coverage`: the rounded-down coverage share | 200,000 | 200,000 each | 0 |
| `ramp`: the readiness stages, up to 200 daily reports per case | 5,000 | 5,000 each | 0 |

`grid` and `reach` contain no randomness, so their three runs are one test repeated. That leaves 1,920,095 distinct generated comparisons, not counting `reach`. Repeated inputs among the random ones were not removed. Each run also compares the seven constants. The seed 1 reports list how often each answer occurred. Every lease state, every signal and every readiness message appeared.

Python 3.12.3, which meets Python 3.12 or newer (CI uses 3.14), gave the same totals for `lease`, `grid` and `reach`. It also gave no disagreement for `signal` and `coverage` at a count of 5,000 and `ramp` at 1,000.

`test_vectors.py` passes 14 tests on both Python versions, covering all 6 decision examples, all 5 lease examples and the lease timing table in `docs/VERIFICATION.md`.

**Can the comparison notice a mistake?** `--selftest` makes deliberately wrong copies of the port in memory, for example one where exactly 15% participation is enough. There are 29 such copies. Each was noticed in seed 1 runs of every kind meant to notice it. Small runs can miss one: `lease` with seed 4 and count 2,000 missed the copy that accepts an `issued` state past its deadline. At the count of 40,000 used above, all three seeds noticed every copy that `lease` can reach. The full `signal`, `coverage` and `ramp` counts were not self-tested, only smaller ones.

## Disagreements

There are no disagreements between `core/policy.cjs` and the port on the inputs above. The line-by-line review found these cases, which the random inputs cannot show:

- **Fixed in the port.** An integer above about 10^308 in a readiness report made the port stop with an `OverflowError`. JavaScript reads such a number as infinity and answers "locked". The port now answers "locked" too, and `test_vectors.py` checks it.
- **Different by choice.** A whole number written as `21600000.0` or `2.16e7` is an ordinary integer in JavaScript. Python's `json` module reads it as a float. The port then refuses the time, or answers PENDING for a count. JavaScript answers normally. The port refuses more, so it never allows anything extra. The documents ask for integers and do not say how they must be written. The replay converts such numbers first and reports the unconverted result separately.
- **Different kind of error.** When the stored state is `null` or `undefined`, `advanceLease` throws "Cannot destructure property" instead of "Invalid trial lease input". Both sides refuse.

Two sources of trouble in Python were checked and are handled. `True` counts as 1 in Python, and the port refuses it. JavaScript divides with rounding, and Python divides integers exactly. For the sizes these functions accept, a rounded quotient cannot reach the next whole number, so both floors agree. That last point is an argument from the size limits, and the coverage inputs just below a hundredth support it.

## Faults that were in the harness

The generator crashed. It sometimes replaced a row with something that is not a row and then tried to edit it. The error in `ramp`, "Unterminated string", was the last line cut off by that crash. The same fault in `signal` was worse: with seed 1 and count 5,000 the generator stopped after 106 histories, and the replay still printed 0 disagreements and passed. Any earlier `signal` result from this harness should be ignored.

The generator now skips such rows, writes all output synchronously and ends with a line that states how many lines it wrote. The replay refuses a stream without that line. This was tested with an empty stream, a stream cut between lines, one cut inside a line and one with a line removed. Each exited with 2. A port altered on purpose, in a copy outside the repository, exited with 1.

`reach` compared two fingerprints that the JavaScript side never sent. Both sides now compute them.

## What "reach" showed

`reach` starts from a fresh state and follows every sequence of checks on whole hours from 0 to 72. It then tries every stored state on the same grid and asks which ones `advanceLease` accepts. Of 2,619,970 candidates it accepts 1,735, and it can produce 1,508 itself. Both implementations have identical sets.

The earlier suggestion is confirmed. 227 accepted states are never produced:

- 225 have state `off` with `seen` at or after the deadline. The function itself would have stored `expired`.
- 2 have state `fault` with `seen` equal to 0. A fault needs a clock reading earlier than `seen`, so `seen` must be above 0.

Accepting them has no effect on what is allowed. For `off`, a check at or after `seen` is also at or after the deadline, so the answer is `expired`. A check before `seen` is a `fault`. A `fault` stays a fault. None of these answers allows work. The run agrees: every later sequence of checks from these states gave 169,068 checks and 0 permissions.

The function refuses the matching case for `issued`, so the treatment of `off` is inconsistent. It is harmless. More generally, these checks do not detect tampering. Changing `off` to `issued` before the deadline gives a state that looks normal.

## What the documents leave unsaid

A second implementer has to guess each of these. The behaviour given is that of `core/policy.cjs`. "The documents" means `docs/VERIFICATION.md`, `INDUSTRY.md`, `CONTRIBUTING.md`, `docs/ACTIVATION.md`, sections 2 and 3 of `docs/ARCHITECTURE_SPEC.md` and `core/vectors.json`.

**Daily counts**

1. A history with fewer than two days is PENDING, although the trial is said to start from ON.
2. An eligible pool of zero is an impossible count and gives PENDING. A day on which nobody has a choice is valid and gives ON.
3. A missing or impossible day after a confirmed pause gives PENDING and not OFF. Neither renews a lease.
4. Day numbers must start at 1 or later.
5. Counts above 90,071,992,547,409 are refused. This is the largest JavaScript safe integer divided by 100.

**Issuer cap**

6. The cap is 20% of *eligible* credentials in `docs/VERIFICATION.md` and in the code. `docs/ARCHITECTURE_SPEC.md` section 2.1 says 20% of *active* credentials. The text does not say whether these are the same set. This should be settled in the documents.
7. A largest issuer of zero is refused. A pool with fewer than five people always fails.

**Lease**

8. An unknown signal, such as PENDING, is an error and not a missing signal. The reference provider converts unverifiable evidence to a missing signal before the call.
9. OFF before any lease is recorded as `off` with a deadline of zero. The next check reports `expired`, although nothing was issued, and that trial can never start.
10. A clock reading equal to the last one is not a rollback.
11. An earlier reading on an expired lease reports `fault`. Neither state allows work.
12. On a trial that has no lease yet, one reading far in the future is stored. Later correct readings then count as a rollback, and the fault is final. The documents do say that rollback is final. They do not mention this case.
13. The latest accepted time is 24 hours below the largest safe integer.
14. Which combinations of stored fields count as damaged is not described.
15. The event names `renewed`, `already-applied` and `withheld` appear in no list.
16. A refused call throws. `INDUSTRY.md` only says that an exception cannot authorize work.

**Coverage and readiness**

17. More tested capacity than the stated total is unknown, not 100%.
18. Tested capacity above 900,719,925,474 units is unknown. An operator counting in very small units would meet this limit.
19. Only the last 180 reports are read. Damaged reports before them have no effect.
20. When several conditions fail, only the first message is returned, in a fixed order.
21. A stage is recalculated from the reports each time. Losing one day returns the result from `review` to `pilot`, because the 60% window is broken as well.

## What this method cannot show

- It says nothing about the registry, storage, signatures, the witness, the provider process or the copy of the policy in the demo page. Only the functions in `core/policy.cjs` were compared.
- It cannot show that the rules are right, or that the documents say what their authors meant.
- Random inputs do not prove that no other input disagrees. `reach` covers whole hours over 72 hours only. The effect argument above does not depend on that grid.
- The inputs travel as JSON. Negative zero, sparse arrays and objects with computed properties cannot be sent. One manual call with a time of negative zero gave a normal lease with `lastSlot` equal to negative zero.
- No person has reviewed this folder.
