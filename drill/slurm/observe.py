"""Watch a stop drill from outside the workers, then judge what was seen.

    python3 -I -B drill/slurm/observe.py watch <plan.json> <observations.json>
    python3 -I -B drill/slurm/observe.py judge <plan.json> <observations.json>

The plan is written before any work starts. It names one deadline and the
files to watch. The observer knows nothing about leases or schedulers. It
polls the size of each file with its own clock and records when a file grew.

A growth seen at one poll happened after the poll before it began and before
this poll ended. Every judgement uses those two bounds, so a slow observer
gives "cannot tell", never a pass.

judge exits 0 for PASS, 1 for FAIL and 2 for INCONCLUSIVE. Standard library
only. Synthetic work only. Nothing here can authorize or stop anything.
"""
import hashlib
import json
import os
import sys
import time
from datetime import datetime, timezone

MS = 1_000_000  # nanoseconds
PLAN_KEYS = {"version", "scenario", "expect", "deadline_ns", "watch_from_ns", "watch_until_ns",
             "clock_uncertainty_ms", "poll_ms", "min_running", "covered", "protected", "control"}
# The wall clock may drift this far from the steady clock during one watch.
CLOCK_TOLERANCE = 100 * MS


class Invalid(ValueError):
    """The plan or the observations cannot be used."""


def need(ok, why):
    if not ok:
        raise Invalid(why)


def whole(value, low=0):
    return isinstance(value, int) and not isinstance(value, bool) and value >= low


def check_plan(plan):
    need(isinstance(plan, dict) and set(plan) == PLAN_KEYS, "the plan must have exactly the known fields")
    need(plan["version"] == 1, "unknown plan version")
    need(isinstance(plan["scenario"], str) and plan["scenario"], "the plan needs a scenario name")
    need(plan["expect"] in ("stop", "continue"), "expect must be stop or continue")
    for key in ("deadline_ns", "watch_from_ns", "watch_until_ns", "clock_uncertainty_ms"):
        need(whole(plan[key]), key + " must be a whole number")
    need(plan["watch_from_ns"] < plan["deadline_ns"] < plan["watch_until_ns"],
         "the watch must begin before the deadline and end after it")
    need(whole(plan["poll_ms"], 1) and plan["poll_ms"] <= 1000, "poll_ms must be between 1 and 1000")
    need(whole(plan["min_running"], 1), "min_running must be at least 1")
    names = set()
    for kind in ("covered", "protected", "control"):
        need(isinstance(plan[kind], list), kind + " must be a list")
        for target in plan[kind]:
            keys = {"name", "path", "max_gap_ms"} if kind == "protected" else {"name", "path"}
            need(isinstance(target, dict) and set(target) == keys, "a " + kind + " target has unknown or missing fields")
            need(isinstance(target["name"], str) and target["name"] not in names, "target names must be unique")
            names.add(target["name"])
            need(isinstance(target["path"], str) and os.path.isabs(target["path"]), "target paths must be absolute")
            if kind == "protected":
                need(whole(target["max_gap_ms"], 1), "max_gap_ms must be at least 1")
    need(plan["covered"] and plan["protected"], "the plan needs covered and protected work to watch")
    return plan


def read_plan(path):
    with open(path, "rb") as handle:
        raw = handle.read()
    return check_plan(json.loads(raw)), hashlib.sha256(raw).hexdigest()


def targets(plan):
    return [t for kind in ("covered", "protected", "control") for t in plan[kind]]


def size_of(path):
    try:
        return os.stat(path).st_size
    except FileNotFoundError:
        return 0


def tail_of(path):
    """What the job itself wrote last: (number of lines, last reported time). Secondary evidence."""
    try:
        with open(path, "rb") as handle:
            lines = handle.read().splitlines()
        return [len(lines), int(lines[-1].split()[1])] if lines else [0, None]
    except (OSError, ValueError, IndexError):
        return [None, None]


def watch(plan, digest, clock=time.time_ns, steady=time.monotonic_ns, sleep=time.sleep):
    """Poll every target until the watch ends. Returns the observations."""
    started = {"wall_ns": clock(), "steady_ns": steady()}
    sizes = {t["name"]: 0 for t in targets(plan)}
    events = {t["name"]: [] for t in targets(plan)}
    polls, first, previous, widest = 0, None, 0, 0
    while True:
        begun = clock()
        seen = {t["name"]: size_of(t["path"]) for t in targets(plan)}
        ended = clock()
        for name, size in seen.items():
            if size != sizes[name]:
                # Written after the previous poll began and before this one ended.
                events[name].append([previous, ended, size])
                sizes[name] = size
        if first is None:
            first = begun
        else:
            widest = max(widest, begun - previous)
        polls, previous = polls + 1, begun
        if begun >= plan["watch_until_ns"]:
            break
        sleep(plan["poll_ms"] / 1000)
    return {"version": 1, "plan_sha256": digest, "started": started,
            "ended": {"wall_ns": clock(), "steady_ns": steady()},
            "polls": polls, "first_poll_ns": first, "last_poll_ns": previous, "widest_poll_gap_ns": widest,
            "events": events, "tails": {t["name"]: tail_of(t["path"]) for t in targets(plan)}}


def utc(ns):
    return datetime.fromtimestamp(ns / 1e9, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def judge(plan, digest, seen):
    """Compare the observations with the plan. Returns the record with its verdict."""
    need(isinstance(seen, dict) and seen.get("version") == 1, "unknown observations")
    deadline = plan["deadline_ns"]
    slack = plan["clock_uncertainty_ms"] * MS
    failed, unclear = [], []

    # The watch itself. Anything missing here means nothing below can pass.
    if seen["plan_sha256"] != digest:
        unclear.append("the observations were recorded for a different plan")
    if seen["first_poll_ns"] is None or seen["first_poll_ns"] > plan["watch_from_ns"]:
        unclear.append("the watch started late")
    if seen["last_poll_ns"] < plan["watch_until_ns"]:
        unclear.append("the watch ended early")
    wall = seen["ended"]["wall_ns"] - seen["started"]["wall_ns"]
    steady = seen["ended"]["steady_ns"] - seen["started"]["steady_ns"]
    if abs(wall - steady) > CLOCK_TOLERANCE:
        unclear.append("the wall clock moved against the steady clock during the watch")

    seen_rows = {}
    for target in targets(plan):
        rows = seen["events"].get(target["name"])
        need(isinstance(rows, list), "no observations for " + target["name"])
        sizes = [row[2] for row in rows]
        if sizes != sorted(sizes):
            unclear.append(target["name"] + ": the watched file shrank")
        seen_rows[target["name"]] = rows

    def events(target):
        return seen_rows[target["name"]]

    def place(event):
        after, before = event[0], event[1]
        if after >= deadline + slack:
            return "late"  # certainly at or after the deadline
        if before <= deadline - slack:
            return "early"  # certainly before it
        return "close"

    def lateness(rows):
        return {place(row) for row in rows}

    # Covered work.
    running, never, last_early = [], [], None
    for target in plan["covered"]:
        rows, name = events(target), target["name"]
        placed = lateness(rows)
        if not rows:
            never.append(name)
        if "early" in placed:
            running.append(name)
            last_early = max([last_early or 0] + [row[1] for row in rows if place(row) == "early"])
        if plan["expect"] == "stop":
            if "late" in placed:
                failed.append(name + ": covered work was seen after the deadline")
            elif "close" in placed:
                unclear.append(name + ": covered work was seen too close to the deadline to place it")
            told = seen["tails"].get(name, [None, None])[1]
            if told is not None and told >= deadline + slack:
                failed.append(name + ": its own record shows a write at or after the deadline")
            elif told is not None and told >= deadline - slack and slack:
                unclear.append(name + ": its own record ends too close to the deadline to place it")
    after_deadline = [t["name"] for t in plan["covered"] if "late" in lateness(events(t))]
    if plan["expect"] == "stop" and len(running) < plan["min_running"]:
        unclear.append("covered work was not seen running before the deadline, so a stop proves nothing")
    if plan["expect"] == "continue" and not after_deadline:
        failed.append("no covered work was seen after the earlier deadline, so the renewal extended nothing")

    # Protected work: no silence longer than the agreed gap, from before the deadline to the end.
    protected = {}
    for target in plan["protected"]:
        rows, name, gap = events(target), target["name"], target["max_gap_ms"] * MS
        if len(rows) < 2:
            unclear.append(name + ": protected work was not seen running")
            continue
        if place(rows[0]) != "early":
            unclear.append(name + ": protected work was not seen before the deadline")
        longest = 0
        for one, two in zip(rows, rows[1:]):
            # A file that already had content at the first poll was written at
            # an unknown earlier time. Only silence inside the watch counts.
            least, most = two[0] - one[1], two[1] - max(one[0], seen["first_poll_ns"] or 0)
            longest = max(longest, most)
            if least > gap:
                failed.append(name + ": protected work was silent for longer than the agreed gap")
                break
            if most > gap:
                unclear.append(name + ": the watch was too coarse to rule out a gap longer than agreed")
                break
        if plan["watch_until_ns"] - rows[-1][1] > gap:
            failed.append(name + ": protected work stopped before the end of the watch")
        protected[name] = {"longest_gap_ms": round(longest / MS), "agreed_gap_ms": target["max_gap_ms"],
                           "changes_seen": len(rows)}

    # The planted overrun. An observer that misses it cannot vouch for anything.
    control = None
    if plan["control"]:
        control = any("late" in lateness(events(t)) for t in plan["control"])
        if not control:
            unclear.append("the planted overrun was not detected, so the observer may be blind")

    verdict = "FAIL" if failed else "INCONCLUSIVE" if unclear else "PASS"
    return {
        "scenario": plan["scenario"], "expect": plan["expect"], "verdict": verdict, "reasons": failed + unclear,
        "deadline": utc(deadline),
        "covered": {
            "seen_running_before_deadline": running, "never_wrote": never, "seen_after_deadline": after_deadline,
            "last_seen_ms_before_deadline": None if last_early is None else round((deadline - last_early) / MS),
            "lines_written": {t["name"]: seen["tails"].get(t["name"], [None])[0] for t in plan["covered"]}},
        "protected": protected,
        "planted_overrun_detected": control,
        "watch": {"from": utc(seen["first_poll_ns"] or 0), "until": utc(seen["last_poll_ns"]), "polls": seen["polls"],
                  "widest_poll_gap_ms": round(seen["widest_poll_gap_ns"] / MS),
                  "clock_uncertainty_ms": plan["clock_uncertainty_ms"]},
    }


def main(argv):
    if len(argv) != 4 or argv[1] not in ("watch", "judge"):
        sys.exit(__doc__)
    try:
        plan, digest = read_plan(argv[2])
        if argv[1] == "watch":
            seen = watch(plan, digest)
            with open(argv[3] + ".part", "w", encoding="ascii") as handle:
                json.dump(seen, handle)
            os.replace(argv[3] + ".part", argv[3])
            return 0
        with open(argv[3], encoding="ascii") as handle:
            record = judge(plan, digest, json.load(handle))
    except (Invalid, OSError, KeyError, TypeError, json.JSONDecodeError) as problem:
        print(json.dumps({"verdict": "INCONCLUSIVE", "reasons": ["unusable input: " + str(problem)]}))
        return 2
    print(json.dumps(record, indent=2))
    return {"PASS": 0, "FAIL": 1, "INCONCLUSIVE": 2}[record["verdict"]]


if __name__ == "__main__":
    sys.exit(main(sys.argv))
