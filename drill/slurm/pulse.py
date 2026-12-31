"""Synthetic workload for the stop drill. It appends one line per interval.

No lease logic here, on purpose: the job does not know about any deadline.
It ends by itself after a fixed number of lines, even if everything else fails.

    python3 -I -B pulse.py <file> <interval ms> <lines> [stubborn]

"stubborn" ignores SIGTERM, like a training process that does not stop when asked.
"""
import signal
import sys
import time

if __name__ == "__main__":
    path, interval_ms, lines = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    if sys.argv[4:] == ["stubborn"]:
        signal.signal(signal.SIGTERM, signal.SIG_IGN)
    elif sys.argv[4:]:
        raise SystemExit("unknown option")
    if not 1 <= interval_ms <= 10_000 or not 1 <= lines <= 100_000:
        raise SystemExit("interval or line count out of range")
    with open(path, "ab", buffering=0) as out:
        for index in range(lines):
            out.write(f"{index} {time.time_ns()}\n".encode())
            time.sleep(interval_ms / 1000)
