"""Check the offline trial against a separate, fixed Python model. No live authority."""
import argparse
import datetime
from hashlib import sha256
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
HOUR = 3_600_000
FIRST = (datetime.date(2027, 1, 2) - datetime.date(1970, 1, 1)).days
# All times are artificial milliseconds from the first lease.
MIDNIGHT = 48 * HOUR
SCENARIOS = {
    "pause":    ([[1, "OFF", 1]], 42),
    "withdraw": ([[1, "OFF", 1], [MIDNIGHT - 1, "WITHDRAW", 2]], 48),
    "late":     ([[1, "OFF", 1], [MIDNIGHT + 1, "WITHDRAW", 2]], 42),
    "continue": ([[1, "ON", 1]], 48),
    "offline":  ([[1, "OFF", 1]], 0),
    "change":   ([[1, "ON", 1], [24 * HOUR + 1, "OFF", 2]], 48),
    "device":   ([[1, "OFF", 1]], 42),
    "duplicate":([[1, "OFF", 1], [MIDNIGHT + 61_000, "WITHDRAW", 2]], 42),
}


def local_actions(name, edits):
    # A saved preference and an alert setting are separate from registry status.
    actions = [["verify-btn", "none", False], ["alerts", "none", True]]
    for _, choice, revision in edits:
        if choice == "WITHDRAW":
            actions.append(["withdraw", "none", True])
        else:
            control = "sw" if revision == 2 else "choose-" + choice.lower()
            actions.append([control, choice, True])
    if name == "device":
        actions.append(["empty-storage", "locked", False])
    return actions


def observations(name):
    # Times here are holder query times. They do not prove the acceptance time.
    if name not in {"late", "withdraw", "duplicate"}:
        return []
    result = "accepted" if name == "withdraw" else "pending"
    retries = []
    if result == "pending":
        after = 1 if name == "late" else 61_000
        retries.append([MIDNIGHT + after, "accepted"])
    return [[MIDNIGHT-2, "unknown"], [MIDNIGHT-1, result], [MIDNIGHT, result],
            *retries, [MIDNIGHT+62_000, "accepted"]]


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("ascii")


def unique(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("duplicate JSON property")
    return result


def history(edits):
    rows = []
    tip = "0" * 64
    for i in range(5):
        at = (i - 1) * 24 * HOUR
        choice = next((edit[1] for edit in reversed(edits) if edit[0] < at), None)
        active = choice in ("ON", "OFF")
        off = 11 + int(active and choice == "OFF")
        cast = 19 + int(active)
        day = FIRST + i
        previous = tip
        tip = sha256(encode(["daily-v1", day, 100, cast, off, 17, previous])).hexdigest()
        rows.append(dict(day=day, eligible=100, cast=cast, off=off, largest=17, previous=previous, tip=tip))
    return rows


def expected():
    cases, beats, updates = [], [], []
    for name, (schedule, last) in SCENARIOS.items():
        edits = [edit[:] for edit in schedule]
        rows = history(edits)
        # Only the two days immediately preceding the final renewal attempt
        # can form a streak in these fixtures. The initial two were neutral.
        pause = all(20*r["cast"] > 3*r["eligible"] and 5*r["off"] >= 3*r["cast"] for r in rows[2:4])
        states, n = [], 0
        for hour in range(0, 73, 6):
            for offset in ([-1, 0, 1] if hour in (24, 66, 72) else [0]):
                t = hour * HOUR + offset
                signal = None
                if not offset and (hour == 0 or (hour <= 48 and name != "offline")):
                    signal = "OFF" if pause and hour == 48 else "ON"
                deadline = (min(t // (6 * HOUR) * 6, last) + 24) * HOUR
                allowed = t < deadline
                phase = "expired" if not allowed else "off" if pause and t >= 48*HOUR else "issued"
                states.append([t, signal, phase, deadline, allowed])
                beats.append(f"{name} {t}\n")
                if allowed:
                    n += 1
                    # Closed form after n gradient steps for the one-sample model.
                    updates.append(f"{name} {t} {1 - 2.0**(-n)}\n")
        cases.append(dict(scenario=name, edits=edits, history=rows, states=states,
                          controls=local_actions(name, edits), receipts=observations(name),
                          stop=73 if name == "withdraw" else 72 if name in {"late", "duplicate"} else None,
                          repeated=[2, 2] if name == "duplicate" else []))
    return cases, "".join(beats).encode(), "".join(updates).encode()


def validate(trace, beats, updates, adapter, nonce):
    received = json.loads(trace.decode("utf-8"), object_pairs_hook=unique)
    cases, wanted_beats, wanted_updates = expected()
    # Canonical encoding distinguishes true from 1 and rejects extra fields.
    if encode(received) != encode(dict(adapter=adapter, nonce=nonce, cases=cases)):
        raise ValueError("incorrect controls, receipt, edit, count, lease or run identifier")
    if beats != wanted_beats:
        raise ValueError("protected work mismatch")
    if updates != wanted_updates:
        raise ValueError("covered work mismatch")
    return sha256(encode(cases) + beats + updates).hexdigest()


def copy_pinned(source, target, digest):
    if source.is_symlink() or not source.is_file() or source.stat().st_size > 200_000:
        raise ValueError(f"missing or unsupported source {target.name}")
    with source.open("rb") as stream:
        raw = stream.read(200_001)
    if sha256(raw).hexdigest() != digest:
        raise ValueError(f"unreviewed bytes in {target.name}")
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("xb") as dest:
        dest.write(raw)


def stage(source, root, claude):
    # Only the runner's own manifest and harness are trusted. Never load a
    # candidate's workflow, tests, dependency tree or proposed checker.
    files = json.loads((HERE/"sources.json").read_bytes(), object_pairs_hook=unique)
    if len(files) != 16:
        raise ValueError("incomplete source list")
    for name, digest in files.items():
        if Path(name).is_absolute() or ".." in Path(name).parts:
            raise ValueError("bad manifest path")
        copy_pinned(source/name, root/name, digest)
    copy_pinned(HERE/"trial.cjs", root/"validation/trial.cjs",
                "f210761d2f83c7e0f01a97dc1ac27356ab921bf47e0cb42663c1978c316521c4")
    copy_pinned(HERE/"controls.cjs", root/"validation/controls.cjs",
                "cd3b68807684412f63fb5a8c0d521f03e58ee10f0752eb6471bea9a785259f98")
    if claude is not None:
        copy_pinned(claude, root/"review/claude/adapter/provider.cjs",
                    "23232203734bd04c2c60e1506bc8e74177d16f4e5c5d6ad61703fb152f0b188a")


def observe(source, claude=None):
    adapter = "claude" if claude is not None else "reference"
    nonce = secrets.token_hex(16)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        stage(source, root, claude)
        run = subprocess.run(
            ["node", str(root / "validation/trial.cjs"), adapter, nonce],
            cwd=tmp, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120,
            env={"PATH":os.environ["PATH"], "HOME":tmp, "TMPDIR":tmp, "TEMP":tmp, "TMP":tmp},
        )
        if run.returncode:
            raise ValueError(f"{adapter} trial failed. Check the required version and adapter file.")
        return validate(run.stdout, (root/"heartbeats").read_bytes(), (root/"updates").read_bytes(),
                        adapter, nonce)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="local checkout of the reviewed RSI source")
    parser.add_argument("--claude", type=Path, help="also require the reviewed Claude adapter file")
    args = parser.parse_args()
    try:
        digest = observe(args.source)
        if args.claude and observe(args.source, args.claude) != digest:
            raise ValueError("provider results differ")
    except (ValueError, OSError, RecursionError, subprocess.SubprocessError) as exc:
        sys.exit(f"HOLD  {exc}")
    label = "reference and Claude" if args.claude else "reference only"
    print(f"MATCH  {label}  {digest}")
    if not args.claude:
        print("INCOMPLETE  No second adapter checked.")
    for scenario, (_, last) in SCENARIOS.items():
        timeline = " / ".join(status for _, status in observations(scenario))
        print(f"{scenario:10}  first denied at {last + 24} h  {timeline}")
    cases, beats, updates = expected()
    print(f"Per adapter: {len(cases)} scenarios, {beats.count(b'\n')} protected heartbeats, "
          f"{updates.count(b'\n')} covered steps. Simulated controls only.")
    print("Synthetic exercise only. No activation or merge authority.")
    if not args.claude:
        sys.exit(2)
