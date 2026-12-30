"""Fixed, finite test loads. Only start inside the empty experiment folder."""
import sys
from time import monotonic_ns, sleep

if __name__ == "__main__":
    kind, = sys.argv[1:]
    if kind not in {"covered", "protected"}:
        raise SystemExit(1)
    weight = 0.0
    with open(kind, "xb", buffering=0) as out:
        # No lease logic here. End after 120 pulses even if the observer exits.
        for index in range(120):
            if kind == "covered":
                weight += (1.0 - weight) * 0.125
            out.write(f"{index} {monotonic_ns()} {weight}\n".encode())
            sleep(0.010)
