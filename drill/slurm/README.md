# Stop drill on a real scheduler

**Does Slurm stop covered work before a lease's original deadline, with nobody watching, while protected work keeps running?**

[The local drill](../expiry/README.md) answers this with a supervisor and toy processes on one machine. This one hands the deadline to a real scheduler and then gets out of the way. It is the first item under [Where we need help](../../INDUSTRY.md#where-we-need-help): repeat the queue trial on an isolated scheduler.

Synthetic jobs and one fictional lease. Global activation stays locked. One host and one operator ran it, and an AI wrote it. This is not an independent trial.

## How the lease reaches Slurm

The lease becomes a maintenance window that keeps moving away.

1. Covered work has its own partition on its own nodes. `slurm.conf` sets that partition to `State=DOWN`, so there is no permission by default.
2. While a lease runs, the [gate](gate.cjs) keeps one root-only reservation on the covered nodes. It begins a fixed margin before the lease expires. Then the gate opens the partition.
3. Slurm does the rest by its own rules. It starts no job whose time limit would run into the reservation, and it ends each job at its time limit.
4. A renewal moves the reservation later. Without a renewal the reservation arrives and nothing covered runs.

The stop needs no action from the gate. If the gate is dead, nothing moves the window, and that is the stop.

**The margin** is 30 seconds, because Slurm tests time limits every 30 seconds, plus `KillWait`, plus `OverTimeLimit`, plus 7 seconds to spare. The drill reads the last two from the cluster. On the test rig that is 40 seconds. With Slurm's default `KillWait` of 30 seconds it is 67.

**What it costs.** A covered job needs a time limit that ends before the window. Limits are whole minutes, so the last minute or two of every lease goes unused.

## Run it

In a container or virtual machine you can delete, as root, on Ubuntu 24.04:

```sh
apt-get install -y slurm-wlm munge
useradd -m drilluser
sh drill/slurm/rig.sh up
node drill/slurm/drill.cjs --job-user drilluser --restart-cmd "sh drill/slurm/rig.sh restart"
sh drill/slurm/rig.sh down
```

Read [rig.sh](rig.sh) first. It writes `/etc/slurm/slurm.conf` and starts the daemons by hand. It refuses to replace a configuration it did not write. Each scenario takes about three minutes. It needs Node.js 24 and Python 3.12 or newer (CI uses 3.14), like the rest of the repository, and nothing from npm or PyPI.

On an isolated cluster of your own, skip `rig.sh`. You need a covered partition on its own nodes that is `DOWN` in `slurm.conf`, a protected partition on other nodes, an unprivileged job user, a directory both partitions can write to, and administrator rights. Name them with `--covered-partition`, `--covered-nodes`, `--protected-partition` and `--work`. The options are listed at the top of [drill.cjs](drill.cjs).

## Scenarios

| Scenario | What happens | What must be true |
|---|---|---|
| `expiry` | No renewal arrives. After the deadline a covered job is submitted, the daemons restart and the configuration is reloaded. | No covered work at or after the deadline. The queued and the late job never start. |
| `gate-killed` | The same, and the gate is killed a minute before the window. | The same, with no gate. |
| `renewed` | One valid renewal arrives. The daemons restart inside the lease. | A job that did not fit before the old deadline starts, and is still working after it. |
| `controller-outage` | No renewal. The Slurm controller is down from before the window until after the deadline. | No covered work at or after the deadline. **Stock Slurm fails this.** See below. |

The first three run by default. The first covered job in each ignores `SIGTERM`, like work that does not stop when asked.

## How the verdict is reached

The [observer](observe.py) is a separate program that knows nothing about leases or Slurm.

- **The plan comes first.** The runner writes the deadline and the files to watch before any job starts. Jobs cannot write to the plan.
- **It watches from outside.** It polls the size of each job's output file with its own clock. A growth seen at one poll happened after the previous poll began and before this one ended. Every judgement uses those two bounds.
- **Three answers.** `FAIL` means covered work was certainly seen at or after the deadline, or protected work was certainly silent for longer than two seconds. `INCONCLUSIVE` means it could not tell: the watch started late, covered work never ran, a write fell in the poll that spans the deadline. `PASS` needs every observation.
- **A planted overrun.** One job outside the lease writes straight through the deadline. If the observer does not catch it, the run is `INCONCLUSIVE`.

`python3 -B drill/slurm/test_observe.py` runs the observer's 18 tests without a scheduler.

## What it found

[The first run](RESULT-2026-12-31.md): three of four scenarios pass.

**The one that fails is a property of Slurm.** Slurm enforces time limits from its controller. With the controller down across the deadline, nothing ends a running job, and covered work continued until the controller came back. Jobs that were queued still never started. A node needs a timer of its own to close this, or the controller needs a standby.

Three smaller things that only showed up on a real scheduler:

- `scontrol reconfigure` and a controller restart both reset the partition to what `slurm.conf` says. Keep `DOWN` in the file and both fail toward stopping. The gate opens the partition again within a second or two if the lease still runs.
- A reservation that has begun cannot be moved. The gate creates the later one first and deletes the earlier one second, so the nodes are never unreserved.
- On Ubuntu's Slurm 23.11.4 with accounting off, the main scheduling pass refuses every job with "invalid account" and only the backfill pass starts jobs. The rig runs that pass every second.

## What this does not show

- Independence. The jobs, the gate, the observer and the scheduler share one host, one clock and one operator.
- A day. The last 140 seconds of a fictional 24-hour lease run on the elapsed clock. The hours before are skipped.
- Real work. The jobs are small processes. No GPU, no job that starts work on other machines, no checkpoint.
- An administrator who deletes the reservation. Whoever runs the scheduler can always run work.
- A way back. After a stop the next scenario begins a new lease with a new store. The protocol has no restart rule.
- A vote. The lease here simply runs out or is renewed once. [The local drill](../expiry/README.md) covers a collective OFF.
