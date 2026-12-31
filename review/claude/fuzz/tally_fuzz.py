"""Differential test, checker side. Replays each line from tally-fuzz.cjs with
audit/recount.py verify() and compares the outcome with reference/tally.cjs.

    node review/claude/fuzz/tally-fuzz.cjs [seed] [count] | python3 -B review/claude/fuzz/tally_fuzz.py

Reads synthetic aggregate rows from stdin. Imports the checker unchanged.
Exit 0 when both implementations agree on every line, 1 otherwise.
"""
import collections
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "audit"))
from recount import verify  # noqa: E402


def replay(case):
    try:
        return verify(case.get("rows"), case.get("day"), case.get("tip"))
    except ValueError:
        return "REJECT"
    except Exception as error:  # Not a deliberate check. Report it separately.
        return f"CRASH {type(error).__name__}: {error}"


def family(outcome):
    return "CRASH" if outcome.startswith("CRASH") else outcome


BIG = ((1 << 53) - 1) // 100


def boundaries(row):
    """Name the rule boundaries one accepted daily record sits on."""
    eligible, cast, off, largest = (row[k] for k in ("eligible", "cast", "off", "largest"))
    if 100 * cast == 15 * eligible:
        yield "participation exactly 15%"
    if cast == 15 * eligible // 100 + 1:
        yield "participation one choice above 15%"
    if cast and 100 * off == 60 * cast:
        yield "OFF share exactly 60%"
    if cast and off == -(-60 * cast // 100) - 1:
        yield "OFF share one choice below 60%"
    if 5 * largest == eligible:
        yield "largest issuer exactly 20%"
    if eligible >= BIG - 3:
        yield "pool within 3 of the largest accepted size"


def main():
    pairs = collections.Counter()
    kinds = collections.Counter()
    decided = collections.Counter()
    edges = collections.Counter()
    mismatches, crashes = [], []
    total = 0
    for line in sys.stdin:
        if not line.strip():
            continue
        case = json.loads(line)
        total += 1
        js, py = case["js"], replay(case)
        pairs[(family(js), family(py))] += 1
        for kind in case.get("kind", ["unlabelled"]):
            kinds[kind] += 1
            if js in ("ON", "OFF"):
                decided[kind] += 1
        accept = lambda outcome: outcome in ("ON", "OFF")
        if accept(js) and accept(py):
            for row in case["rows"]:
                edges.update(boundaries(row))
        if (js if accept(js) else "REFUSED") != (py if accept(py) else "REFUSED"):
            mismatches.append((len(line), case, py))
        elif family(js) == "CRASH" or family(py) == "CRASH":
            crashes.append((len(line), case, py))

    print(f"{total} histories replayed")
    print("Outcome pairs (reference/tally.cjs, audit/recount.py):")
    for (js, py), n in sorted(pairs.items(), key=lambda item: -item[1]):
        print(f"  {js:7} {py:7} {n}")
    print("Input classes (cases, of which the JavaScript side reached ON or OFF):")
    for kind, n in sorted(kinds.items(), key=lambda item: -item[1]):
        print(f"  {kind:26} {n:6} {decided[kind]:6}")
    print("Boundary records inside histories that both sides decided:")
    for edge, n in sorted(edges.items(), key=lambda item: -item[1]):
        print(f"  {edge:44} {n:6}")

    def show(title, items):
        items.sort(key=lambda item: item[0])
        print(f"{title}: {len(items)}")
        for _, case, py in items[:2]:
            print(f"  kind {case.get('kind')}  js={case['js']}  py={py}")
            print("  " + json.dumps({k: case.get(k) for k in ("rows", "day", "tip")}, separators=(",", ":")))

    show("Refused by an unintended exception instead of a check (both still refuse)", crashes)
    show("MISMATCHES between the two implementations", mismatches)
    print("AGREE on every accept or refuse decision" if not mismatches else "DISAGREE")
    return 1 if mismatches else 0


if __name__ == "__main__":
    raise SystemExit(main())
