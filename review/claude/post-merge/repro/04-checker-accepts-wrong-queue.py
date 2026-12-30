"""Claim: audit/check_queue.py accepts a trace that no queue produced, and a
trace from a queue whose dispatcher ignores the lease and never reopens it."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[4]
DAY = 86400000


def check(text):
    r = subprocess.run([sys.executable, "-B", str(ROOT / "audit/check_queue.py")],
                       input=text, capture_output=True, text=True, timeout=20)
    return r.returncode, (r.stdout + r.stderr).strip()


made_up = json.dumps([dict(queuedMs=0, runMs=t, expiresMs=DAY, reopened=t > DAY,
                           coveredRan=t < DAY, protectedRan=True) for t in (0, DAY - 1, DAY, DAY + 1)])
a = check(made_up)
print("typed-in trace, no queue run:", a)

scratch = Path("/tmp/pm-mutants")
scratch.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=scratch) as d:
    copy = Path(d) / "copy"
    shutil.copytree(ROOT, copy, ignore=shutil.ignore_patterns(".git", "review"))
    path = copy / "scripts/queue.cjs"
    text = path.read_text()
    for old, new in (
        ("if (result.allowed === true) jobs.covered();", "if (jobs.runMs < DAY) jobs.covered();"),
        ("        gate.close();\n        gate = undefined;\n        gate = open();\n", ""),
    ):
        assert text.count(old) == 1, old
        text = text.replace(old, new)
    path.write_text(text)
    node = os.environ.get("NODE", "node")
    run = subprocess.run([node, "scripts/queue.cjs", "--json"], cwd=copy, capture_output=True, text=True, timeout=60)
    b = check(run.stdout)
    print("dispatcher ignores the lease, provider never reopened:", b)
ok = a[0] == 0 and b[0] == 0 and run.returncode == 0
print("REPRODUCED" if ok else "NOT REPRODUCED")
sys.exit(0 if ok else 1)
