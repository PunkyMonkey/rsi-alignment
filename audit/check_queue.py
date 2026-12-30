"""Check the reported synthetic queue trace from node scripts/queue.cjs --json."""
import sys

from recount import load_history

EXPIRY_MS = 24 * 60 * 60 * 1000
RUNS = (0, EXPIRY_MS - 1, EXPIRY_MS, EXPIRY_MS + 1)


def verify(rows):
    """All four pairs entered the queue at issue. The provider reopened after expiry."""
    if not isinstance(rows, list) or len(rows) != len(RUNS):
        raise ValueError("expected four queue observations")
    for number, (row, run_ms) in enumerate(zip(rows, RUNS), 1):
        expected = {
            "queuedMs": 0,
            "runMs": run_ms,
            "expiresMs": EXPIRY_MS,
            "reopened": run_ms > EXPIRY_MS,
            "coveredRan": run_ms < EXPIRY_MS,
            "protectedRan": True,
        }
        if not isinstance(row, dict) or row.keys() != expected.keys():
            raise ValueError(f"observation {number} has missing or unexpected fields")
        for key, value in expected.items():
            # Python would otherwise accept 0 or 1 as a boolean.
            if type(row[key]) is not type(value) or row[key] != value:
                raise ValueError(f"observation {number} at {run_ms} ms expected {key}={value}")


def main():
    try:
        verify(load_history(sys.stdin.buffer))
    except (OSError, ValueError, RecursionError) as error:
        print(f"REJECTED   {error}", file=sys.stderr)
        return 1
    print("VERIFIED   Synthetic queue trace matches expiry and protected work expectations")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
