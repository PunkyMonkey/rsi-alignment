"""Read-only cross-check of the trial decision from public totals and a trusted latest tip."""
import argparse
import hashlib
import json
from fractions import Fraction
from pathlib import Path
import sys

EXAMPLE_DAY = 20821
EXAMPLE_TIP = "bea9a454085b54cddc291b5fe4e0cf5c6b3e745ea3bb3f5662f0ea15a0070d1e"
MAX_BYTES = 8 * 1024 * 1024
MAX_SAFE = (1 << 53) - 1
NUMBERS = ("day", "eligible", "cast", "off", "largest")
COLUMNS = set(NUMBERS) | {"previous", "tip"}


def unique_fields(pairs):
    record = dict(pairs)
    if len(record) != len(pairs):
        raise ValueError("duplicate JSON field")
    return record


def load_history(stream):
    raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("history exceeds local review limit")
    return json.loads(raw.decode("utf-8"), object_pairs_hook=unique_fields)


def fingerprint(row):
    values = ["daily-v1", *(row[name] for name in NUMBERS), row["previous"]]
    encoded = json.dumps(values, separators=(",", ":")).encode("ascii")
    return hashlib.sha256(encoded).hexdigest()


def verify(rows, day, tip):
    """Replay the same trial policy using exact fractions. Never issue a lease."""
    if not isinstance(rows, list) or len(rows) < 2:
        raise ValueError("need at least two daily records")
    if type(day) is not int or not 0 <= day <= MAX_SAFE:
        raise ValueError("invalid expected day")
    previous = "0" * 64
    streak = 0
    signal = "ON"
    for expected, row in enumerate(rows, day - len(rows) + 1):
        if not isinstance(row, dict) or set(row) != COLUMNS:
            raise ValueError("wrong aggregate fields")
        if any(type(row[k]) is not int or not 0 <= row[k] <= MAX_SAFE for k in NUMBERS):
            raise ValueError("invalid integer")
        if expected < 1 or row["day"] != expected or row["previous"] != previous:
            raise ValueError("day or chain discontinuity")
        eligible, cast, off, largest = (row[k] for k in NUMBERS[1:])
        if not off <= cast <= eligible <= MAX_SAFE // 100 or not 0 < largest <= eligible:
            raise ValueError("impossible aggregate")
        if Fraction(largest, eligible) > Fraction(1, 5):
            raise ValueError("issuer above the trial cap")
        previous = fingerprint(row)
        if row["tip"] != previous:
            raise ValueError("aggregate fingerprint mismatch")
        participates = Fraction(cast, eligible) > Fraction(15, 100)
        pauses = cast > 0 and Fraction(off, cast) >= Fraction(3, 5)
        streak = streak + 1 if participates and pauses else 0
        if streak >= 2:
            signal = "OFF"  # No restart path in this rehearsal.
    if previous != tip:
        raise ValueError("latest checkpoint mismatch")
    return signal


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", nargs="?", help="aggregate file or - for stdin")
    parser.add_argument("--day", type=int, help="independently expected final UTC day")
    parser.add_argument("--tip", help="independently retained latest fingerprint")
    parser.add_argument("--example", action="store_true", help="check the fixed fictional exercise")
    args = parser.parse_args()
    if args.example:
        if args.path is not None or args.day is not None or args.tip is not None:
            parser.error("use --example alone")
        args.path = Path(__file__).with_name("example.json")
        args.day, args.tip = EXAMPLE_DAY, EXAMPLE_TIP
    elif not args.path or args.day is None or not args.tip:
        parser.error("supply a file, --day and --tip, or use --example")
    try:
        if args.path == "-":
            rows = load_history(sys.stdin.buffer)
        else:
            with open(args.path, "rb") as stream:
                rows = load_history(stream)
        result = verify(rows, args.day, args.tip)
    except (OSError, ValueError, RecursionError) as error:
        print(f"REJECTED   {error}", file=sys.stderr)
        return 1
    print(f"VERIFIED   {len(rows)} aggregate days   Trial result {result}   No live authorization")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
