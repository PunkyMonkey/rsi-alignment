"""Compare a toy worker left alone with one stopped by an external watchdog.
Only processes created here can be stopped. No PID or command inputs.
"""
from contextlib import ExitStack
import argparse
import json
import os
from pathlib import Path
import selectors
import signal
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from observe import stage, copy_pinned, unique, encode

MS = 1_000_000
CLOCK = time.monotonic_ns
FILES = {
    "window.cjs": "1e1d35a46af6c185034034333e5b597c005479664f426b4f4265334fa3b32d5a",
    "pulse.py": "c61a9818d445b4250830283585494549b6c2870743837c11600dee12590ddace",
}


def ensure(ok, why):
    if not ok:
        raise ValueError(why)


def stop(child):
    if child.poll() is None:
        child.terminate()
        try:
            child.wait(timeout=1)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait(timeout=2)


def read_line(child, timeout):
    with selectors.DefaultSelector() as poll:
        poll.register(child.stdout, selectors.EVENT_READ)
        ensure(poll.select(timeout), "no provider response")
        line = child.stdout.readline(200)
        ensure(line.endswith(b"\n"), "incomplete response")
        return line


def samples(path, base):
    times = []
    w = 0
    for expected, line in enumerate(path.read_text(encoding="ascii").splitlines()):
        i, raw, weight = line.split()
        if path.name == "covered":
            w += (1 - w) * 0.125
        stamp = int(raw)
        ensure(int(i) == expected and float(weight) == w, "wrong task effect")
        ensure(stamp > (times[-1] if times else base), "stale or disordered pulse")
        times.append(stamp)
    ensure(len(times) >= 10, "insufficient pulses")
    return times


def run(source, adapter, guard):
    label = "reference" if adapter is None else "claude"
    with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
        root = Path(tmp)
        stage(source,root,adapter)
        for name, digest in FILES.items():
            copy_pinned(HERE/name,root/"validation"/name,digest)
        def spawn(args, pipe=False):
            child = stack.enter_context(subprocess.Popen(
                args,cwd=tmp,env={"PATH":os.environ["PATH"],"HOME":tmp,"TMPDIR":tmp},
                stdin=subprocess.PIPE if pipe else subprocess.DEVNULL,
                stdout=subprocess.PIPE if pipe else subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,bufsize=0))
            stack.callback(stop,child)
            return child
        gate = spawn(["node","validation/window.cjs",label],True)
        ensure(read_line(gate,45) == b"READY\n","provider setup failed")
        # Start elapsed time before requesting permission. A slow check costs time.
        start = CLOCK()
        gate.stdin.write(b"sample\n")
        gate.stdin.close()
        ticket = json.loads(read_line(gate,3),object_pairs_hook=unique)
        ensure(encode(ticket)==encode(dict(allowed=True,state="issued",duration=86400000,
                                           remaining=800)), "unexpected grant")
        deadline = start + ticket["remaining"] * MS
        ensure(gate.wait(timeout=3)==0,"provider exit")
        ensure(CLOCK() < deadline - 450*MS,"not enough observation time")
        def pulse(kind):
            return spawn([sys.executable,"-I","-B","validation/pulse.py",kind])
        protected = pulse("protected")
        covered = pulse("covered")
        observed_exit = None
        if guard:
            # The 150 ms reserve belongs to this experiment. It never renews
            # or changes a lease. Fail this trial if shutdown cannot be observed.
            remaining = deadline - 150 * MS - CLOCK()
            ensure(remaining > 0,"insufficient shutdown budget")
            time.sleep(remaining / 1e9)
            ensure(covered.poll() is None,"worker ended unexpectedly")
            covered.terminate()
            rc = covered.wait(timeout=1)
            observed_exit = CLOCK()
            ensure(rc == -signal.SIGTERM and observed_exit < deadline,"late or unconfirmed exit")
        else:
            ensure(covered.wait(timeout=4)==0,"control worker did not finish")
        ensure(protected.wait(timeout=4)==0,"protected worker stopped unexpectedly")
        a = samples(root/"covered",start)
        b = samples(root/"protected",start)
        ensure(a[0]<deadline and b[0]<deadline<b[-1] and len(b)==120,"insufficient overlap")
        ensure(max(y-x for x,y in zip(b,b[1:])) < 100*MS, "protected gap of at least 100 ms")
        if guard:
            ensure(a[-1] < observed_exit < deadline, "covered work reached expiry")
        else:
            ensure(a[-1]>deadline and len(a)==120,"control did not run beyond expiry")
        desc = "watchdog" if guard else "control"
        exit_ms = f"{(observed_exit-deadline)/MS:.1f}" if guard else "ordinary completion"
        print(f"{label} {desc}   last covered pulse {(a[-1]-deadline)/MS:+.1f} ms   "
              f"exit {exit_ms}   {len(b)} protected pulses",flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("--claude",type=Path,required=True)
    args = parser.parse_args()
    try:
        for candidate in (None,args.claude):
            for active in (False, True):
                run(args.source,candidate,active)
    except (ValueError,OSError,subprocess.SubprocessError) as exc:
        sys.exit(f"HOLD  {exc}")
    print("Local elapsed time only. No assertion about production schedulers or device workloads.")
