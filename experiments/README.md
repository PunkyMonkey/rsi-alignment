# From a setting to a running job

These experiments are historical snapshots. They do not test current `main`.

What happens when someone withdraws just before midnight? What stops a training job that is still running when permission expires?

These experiments use fictional people, temporary files and a small calculation. No demo preference leaves the browser. No real scheduler, vote or rollout is connected. Global activation stays locked.

| Experiment | What to look for |
|---|---|
| [Setting and receipt](observe.py) | An accepted withdrawal counts even when the reply gets lost. A pending request can leave the previous choice in the count. Retrying later cannot rewrite that count. |
| [Job already in progress](flight.py) | Start one callback before expiry and measure its writes. Compare checking only at the start with checking before each bounded step. |
| [Separate processes](timed.py) | A local supervisor stops a small training process early. A second process keeps writing a heartbeat across expiry. |

[What to protect](PROTECTION.md) explains how to review these results and which decisions remain open.

## Run the quick checks

Use Node.js 24 and Python 3.12 or newer (CI uses 3.14) on Linux. `observe.py` uses f-string syntax that needs Python 3.12 or newer. No packages or accounts are needed to run the tests. From the repository root, inspect the code, then run in a disposable environment with no credentials.

```sh
node --test experiments/test_budget.cjs
python3 -B experiments/test_observe.py
python3 -B experiments/test_flight.py
```

These check the observers and step budget. They do not exercise the two providers.

## Compare both providers

Use the exact snapshots below. The flight comparison labels the queues before and after [#12](https://github.com/PunkyMonkey/rsi-alignment/pull/12) as `before-12` and `after-12`. The [second provider](../review/claude/adapter/provider.cjs) is on `main`. These experiments use a pinned copy so the comparison stays reproducible. Fetching the snapshots requires network access. The experiments run offline.

```sh
base=29d27fc8a24362202e55a318fdf0b227d5c59fb8
queue=5d761443360f78bb0b439aca43ef652b3d93f51f
adapter=e6ec2fb1d328c6d03f7b7c824990982251d5d6a4
git fetch origin "$base" "$queue" "$adapter"
lab=$(mktemp -d)
git worktree add --detach "$lab/base" "$base"
git worktree add --detach "$lab/queue" "$queue"
git worktree add --detach "$lab/alternative" "$adapter"
provider="$lab/alternative/review/claude/adapter/provider.cjs"
```

Read the [source list](sources.json) and [alternative provider](https://github.com/PunkyMonkey/rsi-alignment/blob/e6ec2fb1d328c6d03f7b7c824990982251d5d6a4/review/claude/adapter/provider.cjs) before running. The programs check file contents, copy only the inputs they use and discard temporary test stores. A digest cannot tell you whether the code is safe.

```sh
python3 -I -B experiments/observe.py "$lab/base" --claude "$provider"
python3 -I -B experiments/flight.py "$lab/base" --pr12 "$lab/queue" --claude "$provider"
python3 -I -B experiments/timed.py "$lab/base" --claude "$provider"
```

On Linux, the same three commands can run with networking disabled:

```sh
unshare -rn python3 -I -B experiments/observe.py "$lab/base" --claude "$provider"
unshare -rn python3 -I -B experiments/flight.py "$lab/base" --pr12 "$lab/queue" --claude "$provider"
unshare -rn python3 -I -B experiments/timed.py "$lab/base" --claude "$provider"
```

A nonzero exit means the comparison is incomplete or failed. Omitting the second provider from the first command deliberately exits 2. Inspect changes before updating any digest. When finished, remove only the temporary worktrees created above.

```sh
git worktree remove "$lab/alternative"
git worktree remove "$lab/queue"
git worktree remove "$lab/base"
rmdir "$lab"
```

## How to interpret each result

**Setting and receipt.** [The control harness](controls.cjs) runs the shipped handlers with simulated buttons, storage and key events. It checks the visible choice against the saved one after reload. A separate fictional holder signs explicit actions. The local display cannot prove that the registry accepted a request. The observer checks the holder's status, each closed count, lease deadlines, protected heartbeats and changes to a one-weight model.

The trial fixes 19 other choices among 100 eligible members. Eleven of those 19 support a pause. A new OFF choice makes 12 of 20. Two such days in a row stop renewals. Interrupted requests are tested on both sides of acceptance. Other cases cover keeping or changing a choice, losing local storage, missing renewals and duplicate delivery. Eight cases give 152 heartbeat samples per provider. Each renewed lease still lasts 24 hours.

**Running job.** The comparison deliberately includes a job that keeps writing after its start check. The observer must detect this control. [The experimental budget](budget.cjs) admits a step only if it fits within the time left on both clocks. A missing or backward reading stops the job. A forward clock correction cannot be spent twice. Each provider and queue combination also reopens after expiry. The test assumes a cooperative job with a known maximum step duration.

**Timed stop.** Only the last 800 milliseconds of a fictional 24-hour lease run on a real elapsed clock. The worker has no lease logic. The supervisor requests shutdown 150 milliseconds early and must observe the process exit before expiry. These numbers are test parameters. Timing varies by host. The control deliberately runs past expiry. A busy host can miss the observation window and fail the test.

All runs share one host. They cannot establish human identity, independent timekeeping, screen reader usability or enforcement on a real provider. To challenge the result, predict the counts and deadlines first, then compare your own measurements. Keep real data and sensitive findings out of public reports.
