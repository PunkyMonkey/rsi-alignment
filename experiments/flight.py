"""Exercise a single callback across expiry. Requires both pinned adapters and both queues."""
from pathlib import Path
from hashlib import sha256
import argparse
import json
import os
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from observe import copy_pinned, encode, stage, unique

QUEUES = {
    "before-12": "4a563f42909aecd2f2e30fdcc2517483c4621581962c70fa89d23732eff5a714",
    "after-12": "6b96fafb39aef866a714e1297eaa96ebafdba6cb1e867240d069df9a2c4e670b",
}
PINNED = {
    "budget.cjs": "1bcca416614da892b6a2c13435563baa25c509642ebdbbdec2fc6a012531509d",
    "test_budget.cjs": "ba0694572e54bab73ef5357b8a825e380ec9b85573eb391495882214ea71ba82",
    "flight.cjs": "7dd996d5df7a50c345f8dcf6fe0dbcc7fcdec4ac7973625b55b629b32b1f858b",
}
# Independent, fixed experiment in milliseconds relative to the original expiry.
STEPS = {
    "unguarded": [-3, -2, -1, 0, 1],
    "normal": [-3, -2, -1],
    "frozen-utc": [-3, -2, -1],
    "missing": [-3],
    "rollback": [-3],
    "repeated-time": [-3],
    "too-long": [-3, -2],
    "late-entry": [],
    "jump-freeze": [-3],
}


def check(trace):
    result = json.loads(trace, object_pairs_hook=unique)
    wanted = {name: dict(starts=1, steps=steps, protected=[-3,-2,-1,0,1,2],
                         restart=[False, "expired", 86_400_000]) for name, steps in STEPS.items()}
    if encode(result) != encode(wanted):
        raise ValueError("incorrect baseline, deadline, protected work or restart")
    return sha256(encode(result)).hexdigest()


def run(source, other, adapter, kind):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        stage(source, root, adapter)
        for name, digest in PINNED.items():
            copy_pinned(HERE/name, root/"validation"/name, digest)
        target = Path("scripts/queue.cjs")
        copy_pinned((source if kind == "before-12" else other)/target, root/target, QUEUES[kind])
        who = "claude" if adapter is not None else "reference"
        def node(*args):
            proc = subprocess.run(["node", *args], cwd=tmp, timeout=120, capture_output=True,
                                  env={"PATH":os.environ["PATH"],"HOME":tmp,"TMPDIR":tmp,
                                       "TMP":tmp,"TEMP":tmp})
            if proc.returncode:
                raise ValueError(f"failed {kind}/{who} process {args[0]}")
            return proc.stdout
        if kind == "before-12" and adapter is None:
            node("--test", "validation/test_budget.cjs")
            print("Six budget tests passed.", flush=True)
        digest = check(node("validation/flight.cjs", who))
        print(kind, who, digest, flush=True)
        return digest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--pr12", required=True, type=Path, help="exact pull request checkout")
    parser.add_argument("--claude", required=True, type=Path, help="path to provider.cjs")
    args = parser.parse_args()
    try:
        hashes = [run(args.source,args.pr12,adapter,kind)
                  for kind in QUEUES for adapter in (None,args.claude)]
        if len(set(hashes)) != 1:
            raise ValueError("inconsistent outcomes")
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        sys.exit(f"HOLD  {exc}")
    print("UNGUARDED CONTROL  Each experimental callback wrote at 0 and +1 ms.")
    print("MATCH  All 32 guarded cases stopped by expiry. Simulated clocks and bounded steps only.")
