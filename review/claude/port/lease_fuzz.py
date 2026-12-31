#!/usr/bin/env python3
"""Differential test, replay side.

    node review/claude/port/lease-fuzz.cjs [seed] [count] [kind] | python3 -B review/claude/port/lease_fuzz.py [options]

lease-fuzz.cjs writes JSON lines. Each line carries an input and what
core/policy.cjs returned for it. This script runs every input through the
Python port in trial_v1.py and compares the two answers. A "disagreement" is
an input for which the two implementations answer differently.

Options
  --node PATH   a Node 24 binary. With it, every reported disagreement is
                reduced: smaller inputs are tried against both implementations
                and the smallest one that still disagrees is printed.
  --show N      print at most N disagreements per kind of line (default 5), the
                smallest inputs met.
  --selftest    do not compare. Instead make deliberately wrong copies of the
                port in memory and check that the comparison notices each one.
                Nothing is written to disk.

Exit status: 0 no disagreement, 1 at least one disagreement (or a wrong copy
that went unnoticed in --selftest), 2 no input, nothing compared, or a stream
that is damaged or stops before the generator's closing line.

How the two sides are matched
  - Numbers are read the way JavaScript reads them: 21600000.0 and 2.16e7 are
    the integer 21600000. Lines marked "fmt" are also replayed the way Python's
    json module reads them by default, and that result is reported separately.
  - undefined, NaN and the infinities travel as {"$": "undefined"} and so on.
    A field that JavaScript holds as undefined is treated as an absent field.
  - A lease step is compared as [state, seen, lastSlot, expires, event,
    allowed]. A refusal matches a refusal. JavaScript refusals that are not the
    intended "Invalid trial lease input" error are counted and listed.
  - In a trace, each step starts from the state JavaScript returned for the
    step before it. A disagreement is therefore always a single step from a
    known stored state, and one disagreement cannot cause the next.

Synthetic numbers only. Nothing here changes a rule or touches a reference file.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import subprocess
import sys
import types
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE))
import trial_v1  # noqa: E402

MAX_SAFE = 2 ** 53 - 1
HOUR, DAY, STEP = 3_600_000, 86_400_000, 21_600_000
REFUSED = "T"
FRESH = {"state": "new", "seen": 0, "lastSlot": -1, "expires": 0}


# ----------------------------------------------------------------- wire format

class Undefined:
    """JavaScript's undefined. It is not None: null is a valid signal, undefined is not."""

    __slots__ = ()

    def __repr__(self) -> str:
        return "undefined"


UNDEFINED = Undefined()
TAGS = {"undefined": UNDEFINED, "NaN": float("nan"), "Infinity": float("inf"), "-Infinity": float("-inf")}


def js_number(text: str):
    """A JSON number with a fraction or exponent, as JavaScript holds it."""
    value = float(text)
    return int(value) if value.is_integer() and abs(value) <= MAX_SAFE else value


def dec(value):
    if isinstance(value, list):
        return [dec(item) for item in value]
    if isinstance(value, dict):
        if "$" in value:
            return TAGS[value["$"]]
        out = {}
        for name, item in value.items():
            item = dec(item)
            if item is not UNDEFINED:
                out[name] = item
        return out
    return value


def enc(value):
    if value is UNDEFINED:
        return {"$": "undefined"}
    if isinstance(value, float) and not math.isfinite(value):
        return {"$": "NaN" if value != value else "Infinity" if value > 0 else "-Infinity"}
    if isinstance(value, list):
        return [enc(item) for item in value]
    if isinstance(value, dict):
        return {name: enc(item) for name, item in value.items()}
    return value


def show(value) -> str:
    return json.dumps(enc(value), separators=(",", ":"))


def same(a, b) -> bool:
    """Equal as JavaScript values. true is not 1 and null is not undefined."""
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a == b
    if a is None or b is None:
        return a is b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b or (a != a and b != b)
    if isinstance(a, str) or isinstance(b, str):
        return isinstance(a, str) and isinstance(b, str) and a == b
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
    return a is b


def is_error(value) -> bool:
    return isinstance(value, list) and len(value) == 2 and value[0] == "X" and isinstance(value[1], str)


# ------------------------------------------------------------- running the port

def guarded(fn):
    try:
        return fn()
    except Exception as error:  # noqa: BLE001 - any exception from the port is a finding
        return ["X", type(error).__name__ + ": " + str(error)]


def to_lease(rules, prior):
    """A stored record becomes the port's Lease. Anything else is passed as it is."""
    if not isinstance(prior, dict):
        return prior
    field = lambda name: prior[name] if name in prior else UNDEFINED
    return rules.Lease(field("state"), field("seen"), field("lastSlot"), field("expires"))


def port_lease(rules, prior, now, signal):
    try:
        check = rules.advance_lease(to_lease(rules, prior), now, signal)
    except ValueError as error:
        return REFUSED if str(error) == "Invalid trial lease input" else ["X", "ValueError: " + str(error)]
    except Exception as error:  # noqa: BLE001
        return ["X", type(error).__name__ + ": " + str(error)]
    lease = check.lease
    return [lease.state, lease.seen, lease.last_slot, lease.expires, check.event, check.allowed]


def port_ramp(rules, reports, today, checks):
    def run():
        stage = rules.assess_ramp(reports, today, checks)
        return [stage.stage, stage.reason]
    return guarded(run)


PORT = {
    "lease": port_lease,
    "signal": lambda rules, days: guarded(lambda: rules.trial_signal(days)),
    "qualifies": lambda rules, row: guarded(lambda: rules.qualifies(row)),
    "issuer": lambda rules, eligible, largest: guarded(lambda: rules.issuer_allowed(eligible, largest)),
    "coverage": lambda rules, tested, total: guarded(lambda: rules.coverage_floor(tested, total)),
    "ramp": port_ramp,
}


def verdict(function: str, js, py) -> str:
    """same, differ, port-error, or js-error (both refuse, JavaScript with an unintended error)."""
    if is_error(py):
        return "port-error"
    if is_error(js):
        return "js-error" if function == "lease" and py == REFUSED else "differ"
    return "same" if same(js, py) else "differ"


# ------------------------------------------------------------------ comparison

def outcome(function: str, js) -> str:
    if js == REFUSED or is_error(js):
        return "refused"
    if function == "lease":
        return f"{js[0]}, {js[4]}, {'allowed' if js[5] else 'not allowed'}"
    if function == "ramp":
        return f"{js[0]}: {js[1]}"
    if function == "coverage":
        return "unknown" if js is None else "a percentage"
    return show(js)


class Incomplete(Exception):
    """The stream is not a whole run of the generator, so a clean result would mean nothing."""


def feed(run: "Run", lines) -> None:
    for raw in lines:
        if raw.strip():
            try:
                run.line(raw)
            except json.JSONDecodeError as error:
                raise Incomplete(f"unreadable line: {error}") from None
    if run.open:
        raise Incomplete("the stream stops before the generator's closing line")

class Run:
    def __init__(self, rules, keep: int = 5, collect_strict: bool = True):
        self.rules = rules
        self.keep = keep
        self.collect_strict = collect_strict
        self.lines = Counter()        # lines by kind
        self.cases = Counter()        # compared answers by kind
        self.bad = Counter()          # disagreements by kind
        self.examples = {}            # kind -> list of (function, args, js, py)
        self.js_errors = Counter()    # unintended JavaScript refusals, by message
        self.strict = Counter()       # number-format lines read as Python reads them
        self.outcomes = Counter()     # (kind, what JavaScript answered), to show that every answer was exercised
        self.reach = None
        self.constants = None
        self.open = False             # inside a stream whose closing line has not come yet
        self.since = 0                # lines since that stream began

    def compare(self, kind: str, function: str, args: list, js) -> str:
        py = PORT[function](self.rules, *args)
        result = verdict(function, js, py)
        self.cases[kind] += 1
        self.outcomes[kind, outcome(function, js)] += 1
        if result == "js-error":
            self.js_errors[js[1]] += 1
        elif result != "same":
            self.bad[kind] += 1
            found = self.examples.setdefault(kind, [])
            if self.keep:
                found.append((function, args, js, py))
                found.sort(key=lambda entry: weight(entry[1]))
                del found[self.keep:]
        return result

    # One line of the stream. `raw` is the text, kept for the number-format lines.
    def line(self, raw: str) -> None:
        item = json.loads(raw, parse_float=js_number)
        kind = item.get("t")
        if kind == "end":
            if not self.open or item["lines"] != self.since:
                raise Incomplete(f"the generator wrote {item['lines']} lines and {self.since} arrived")
            self.open = False
            return
        if (kind == "constants") == self.open:
            raise Incomplete("a stream is missing its first or its closing line")
        self.since = 1 if kind == "constants" else self.since + 1
        self.open = True
        if kind == "constants":
            self.do_constants(item)
        elif kind == "lease":
            self.do_lease(item)
            if item.get("fmt") and self.collect_strict:
                self.do_lease(json.loads(raw), strict=True)
        elif kind == "signal":
            self.lines["signal"] += 1
            self.compare("signal number format" if item.get("fmt") else "signal",
                         "signal", [dec(item["days"])], dec(item["js"]))
            if item.get("fmt") and self.collect_strict:
                py = PORT["signal"](self.rules, dec(json.loads(raw)["days"]))
                self.strict["signal: port answers " + show(py) + ", JavaScript " + show(item["js"])] += 1
        elif kind == "qualifies":
            self.lines["qualifies"] += 1
            self.compare("qualifies", "qualifies", [dec(item["row"])], dec(item["js"]))
        elif kind == "issuer":
            self.lines["issuer"] += 1
            self.compare("issuer", "issuer", [dec(item["e"]), dec(item["l"])], dec(item["js"]))
        elif kind == "coverage":
            self.lines["coverage"] += 1
            self.compare("coverage", "coverage", [dec(item["a"]), dec(item["b"])], dec(item["js"]))
        elif kind == "ramp":
            self.lines["ramp"] += 1
            self.compare("ramp", "ramp", [dec(item["r"]), dec(item["d"]), dec(item["c"])], dec(item["js"]))
        elif kind == "reach":
            self.lines["reach"] += 1
            self.do_reach(item)
        else:
            raise ValueError("unknown line type " + repr(kind))

    def do_constants(self, item) -> None:
        self.lines["constants"] += 1
        mine = {name: getattr(self.rules, name) for name in ("HOUR", "DAY", "STEP", "SUNSET", "REVIEW", "SEATS", "QUORUM")}
        self.constants = {"seed": item.get("seed"), "count": item.get("count"), "kind": item.get("kind")}
        self.cases["constants"] += 1
        if not same(item["js"], mine):
            self.bad["constants"] += 1
            self.examples.setdefault("constants", []).append(("constants", [], item["js"], mine))

    def do_lease(self, item, strict: bool = False) -> None:
        fixed = "p" in item
        kind = ("lease grid" if item.get("grid") else "lease number format" if item.get("fmt")
                else "lease stored state" if fixed else "lease trace")
        if not strict:
            self.lines[kind] += 1
        prior = dec(item["p"]) if fixed else dict(FRESH)
        for now, signal, js in item["s"]:
            now, signal, js = dec(now), dec(signal), dec(js)
            if strict:
                py = port_lease(self.rules, prior, now, signal)
                self.strict["lease: port " + ("refuses" if py == REFUSED else "answers") + ", JavaScript " +
                            ("refuses" if js == REFUSED or is_error(js) else "answers")] += 1
            else:
                self.compare(kind, "lease", [prior, now, signal], js)
            # As in tests/core.test.cjs, the returned object is the next stored state.
            if not fixed and isinstance(js, list) and len(js) == 6:
                prior = {"state": js[0], "seen": js[1], "lastSlot": js[2], "expires": js[3]}

    # Which stored states the port can produce, and which it accepts, on the
    # same one-hour grid as the JavaScript side.
    def do_reach(self, item) -> None:
        rules, hours = self.rules, item["hours"]
        key = lambda s: f"{s.state}|{s.seen}|{s.last_slot}|{s.expires}"
        fresh = rules.Lease("new", 0, -1, 0)
        reached, queue = {key(fresh): fresh}, [fresh]
        while queue:
            prior = queue.pop()
            for hour in range(hours + 1):
                for signal in (None, "ON", "OFF"):
                    try:
                        nxt = rules.advance_lease(prior, hour * HOUR, signal).lease
                    except ValueError:
                        continue
                    if key(nxt) not in reached:
                        reached[key(nxt)] = nxt
                        queue.append(nxt)
        accepted, candidates = {}, 0
        for state in ("new", "issued", "off", "fault", "expired"):
            for seen in range(hours + 1):
                for slot in range(-1, hours + 1):
                    for end in range(hours + 25):
                        lease = rules.Lease(state, seen * HOUR, -1 if slot == -1 else slot * HOUR, end * HOUR)
                        candidates += 1
                        try:
                            rules.advance_lease(lease, lease.seen, None)
                        except ValueError:
                            continue
                        accepted[key(lease)] = lease

        def group(s) -> str:
            if s.last_slot == -1:
                return s.state + ", never issued"
            return s.state + ", lease" + (", seen at or after the deadline" if s.seen >= s.expires
                                          else ", seen before the deadline")

        def tally(states, other):
            return dict(Counter(group(s) for k, s in states.items() if k not in other))

        odd = [s for k, s in accepted.items() if k not in reached]
        followed, line = {key(s) for s in odd}, list(odd)
        odd_checks = odd_allowed = 0
        while line:
            prior = line.pop()
            for hour in range(hours + 1):
                for signal in (None, "ON", "OFF"):
                    check = rules.advance_lease(prior, hour * HOUR, signal)
                    odd_checks += 1
                    odd_allowed += check.allowed
                    if key(check.lease) not in followed:
                        followed.add(key(check.lease))
                        line.append(check.lease)

        digest = lambda states: hashlib.sha256("\n".join(sorted(states)).encode()).hexdigest()
        mine = {
            "candidates": candidates, "produced": len(reached), "accepted": len(accepted),
            "producedByState": {state: sum(1 for s in reached.values() if s.state == state)
                                for state in ("new", "issued", "off", "fault", "expired")},
            "acceptedNeverProduced": tally(accepted, reached),
            "producedButRefused": tally(reached, accepted),
            "producedDigest": digest(reached), "acceptedDigest": digest(accepted),
            "oddStatesFollowed": len(followed), "oddChecks": odd_checks, "oddAllowed": odd_allowed,
        }
        theirs = {
            "candidates": item["candidates"], "produced": item["produced"], "accepted": item["accepted"],
            "producedByState": item["producedByState"],
            "acceptedNeverProduced": {name: g["count"] for name, g in item["acceptedNeverProduced"].items()},
            "producedButRefused": {name: g["count"] for name, g in item["producedButRefused"].items()},
            "producedDigest": item["producedDigest"], "acceptedDigest": item["acceptedDigest"],
            "oddStatesFollowed": item["oddStatesFollowed"], "oddChecks": item["oddChecks"], "oddAllowed": item["oddAllowed"],
        }
        self.cases["reach"] += len(mine)
        for name in mine:
            if not same(mine[name], theirs[name]):
                self.bad["reach"] += 1
                self.examples.setdefault("reach", []).append(("reach", [name], theirs[name], mine[name]))
        self.reach = {"hours": hours, **mine,
                      "examples": {name: g["example"] for name, g in item["acceptedNeverProduced"].items()}}

    @property
    def total(self) -> int:
        return sum(self.cases.values())

    @property
    def disagreements(self) -> int:
        return sum(self.bad.values())


# ------------------------------------------------- reduction with a JavaScript oracle

EVALUATOR = r"""
const policy = require(process.argv[1]);
const TAGS = {undefined:undefined, NaN:NaN, Infinity:Infinity, '-Infinity':-Infinity};
const enc = v => v === undefined ? {$:'undefined'} :
  typeof v === 'number' && !Number.isFinite(v) ? {$:String(v)} :
  Array.isArray(v) ? v.map(enc) :
  v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v;
const dec = v => Array.isArray(v) ? v.map(dec) :
  v && typeof v === 'object' ? ('$' in v ? TAGS[v.$] : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)]))) : v;
const run = {
  lease: (p, n, s) => { const r = policy.advanceLease(p, n, s); return [r.state, r.seen, r.lastSlot, r.expires, r.event, r.allowed]; },
  signal: d => policy.trialSignal(d),
  qualifies: r => policy.qualifies(r),
  issuer: (e, l) => policy.issuerAllowed(e, l),
  coverage: (a, b) => policy.coverageFloor(a, b),
  ramp: (r, d, c) => { const s = policy.assessRamp(r, d, c); return [s.stage, s.reason]; }
};
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const {f, a} = JSON.parse(line);
  let out;
  try { out = run[f](...dec(a)); }
  catch (error) {
    out = error instanceof TypeError && error.message === 'Invalid trial lease input' ? 'T' :
      ['X', (error?.constructor?.name ?? typeof error) + ': ' + (error?.message ?? error)];
  }
  process.stdout.write(JSON.stringify(enc(out)) + '\n');
});
"""


class Oracle:
    """Asks core/policy.cjs about one input at a time."""

    def __init__(self, node: str):
        self.process = subprocess.Popen([node, "-e", EVALUATOR, str(ROOT / "core/policy.cjs")],
                                        stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
        self.asked = 0

    def ask(self, function: str, args: list):
        self.asked += 1
        self.process.stdin.write(json.dumps({"f": function, "a": enc(args)}, allow_nan=False) + "\n")
        self.process.stdin.flush()
        reply = self.process.stdout.readline()
        if not reply:
            raise RuntimeError("the JavaScript side stopped answering")
        return dec(json.loads(reply, parse_float=js_number))

    def close(self) -> None:
        self.process.stdin.close()
        self.process.wait(timeout=10)


def smaller(value):
    """Simpler versions of a value, the most drastic first."""
    if isinstance(value, list):
        if len(value) > 1:
            yield value[:len(value) // 2]
            yield value[len(value) // 2:]
        for i in range(len(value)):
            yield value[:i] + value[i + 1:]
        for i, item in enumerate(value):
            for simpler in smaller(item):
                yield value[:i] + [simpler] + value[i + 1:]
    elif isinstance(value, dict):
        for name in value:
            yield {k: v for k, v in value.items() if k != name}
        for name, item in value.items():
            for simpler in smaller(item):
                yield {**value, name: simpler}
    elif isinstance(value, bool) or value is None or value is UNDEFINED or isinstance(value, str):
        return
    elif isinstance(value, int):
        tried = set()
        for candidate in [0, 1, value // 2, *(value - value % unit for unit in (DAY, STEP, HOUR, 1000, 100, 10)), value - 1]:
            if candidate != value and abs(candidate) < abs(value) and candidate not in tried:
                tried.add(candidate)
                yield candidate
    elif isinstance(value, float) and math.isfinite(value):
        for candidate in (0, int(value)):
            if candidate != value:
                yield candidate


def lease_shifts(args):
    """Move a whole lease step earlier by whole slots, keeping every distance."""
    prior, now, _ = args
    if not isinstance(prior, dict):
        return
    times = [v for v in (prior.get("seen"), now, prior.get("lastSlot")) if type(v) is int and v >= 0]
    if not times:
        return
    base = min(times) - min(times) % STEP
    for shift in (base, base - STEP, base // 2 - (base // 2) % STEP, DAY, STEP):
        if shift <= 0:
            continue
        moved = dict(prior)
        for name in ("seen", "lastSlot", "expires"):
            v = moved.get(name)
            if type(v) is int and v >= shift and not (name == "expires" and v == 0):
                moved[name] = v - shift
        yield [moved, now - shift if type(now) is int and now >= shift else now, args[2]]


def weight(args) -> tuple:
    text = show(args)
    return (len(text), text)


def reduce(rules, oracle: Oracle, function: str, args: list, budget: int = 400):
    """The smallest input found for which the two implementations still answer differently."""
    def still(candidate) -> bool:
        return verdict(function, oracle.ask(function, candidate), PORT[function](rules, *candidate)) in ("differ", "port-error")

    start = oracle.asked
    progress = True
    while progress and oracle.asked - start < budget:
        progress = False
        candidates = list(lease_shifts(args)) if function == "lease" else []
        for i, arg in enumerate(args):
            candidates.extend(args[:i] + [simpler] + args[i + 1:] for simpler in smaller(arg))
        for candidate in candidates:
            if oracle.asked - start >= budget:
                break
            if weight(candidate) < weight(args) and still(candidate):
                args, progress = candidate, True
                break
    return args, oracle.ask(function, args), PORT[function](rules, *args)


# -------------------------------------------------------------------- self-test

# Each entry: label, text in trial_v1.py, replacement, kinds of line that can notice it.
LEASE = ("lease trace", "lease stored state", "lease grid")
WRONG_COPIES = [
    ("participation of exactly 15% qualifies", "100 * cast > 15 * eligible", "100 * cast >= 15 * eligible", ("signal", "qualifies")),
    ("OFF share of exactly 60% does not qualify", "100 * off >= 60 * cast", "100 * off > 60 * cast", ("signal", "qualifies")),
    ("three qualifying counts are needed", "paused = paused or streak >= 2", "paused = paused or streak >= 3", ("signal",)),
    ("a pause does not hold after a later count", "paused = paused or streak >= 2", "paused = streak >= 2", ("signal",)),
    ("a skipped day is accepted", "(expected is not None and day != expected)", "(expected is not None and day < expected)", ("signal",)),
    ("an issuer may hold exactly 20% plus one in six", "largest > 0 and 5 * largest <= eligible", "largest > 0 and 5 * largest <= eligible + 1", ("issuer",)),
    ("the lease still runs at its deadline", 'elif state != "new" and now >= expires:', 'elif state != "new" and now > expires:', LEASE),
    ("work is allowed at the deadline", 'allowed = state in ("issued", "off") and now < expires', 'allowed = state in ("issued", "off") and now <= expires', LEASE),
    ("the deadline counts from the check, not the slot", '"issued", slot, slot + DAY, "renewed"', '"issued", slot, now + DAY, "renewed"', LEASE),
    ("a second ON in the same slot renews", "if slot > last_slot:", "if slot >= last_slot:", LEASE),
    ("a later ON lifts a confirmed OFF", 'elif state == "off" or signal == "OFF":', 'elif signal == "OFF":', LEASE),
    ("an earlier clock is not a fault", 'if state == "fault" or now < prior.seen:', 'if state == "fault":', LEASE),
    ("an equal clock reading is a fault", 'if state == "fault" or now < prior.seen:', 'if state == "fault" or now <= prior.seen:', LEASE),
    ("slots are twelve hours long", "STEP = 6 * HOUR", "STEP = 12 * HOUR", LEASE),
    ("an expired lease can be renewed", 'elif state != "new" and now >= expires:', 'elif state != "new" and now >= expires and signal != "ON":', LEASE),
    ("coverage is rounded to the nearest hundredth", "return tested_lower * 10000 // total_upper", "return (tested_lower * 20000 + total_upper) // (2 * total_upper)", ("coverage",)),
    ("more tested than the total counts as 100%", "if tested_lower > total_upper or tested_lower * 10000 > MAX_SAFE:", "if tested_lower * 10000 > MAX_SAFE:", ("coverage",)),
    ("the 180-day window needs 60% on 179 days", 'report["overall"] >= 60', 'report["overall"] >= 60 or index == 0', ("ramp",)),
    ("a stage after review exists", 'return Stage("review", "Example targets met. Independent validation and public approval are still required.")',
     'return Stage("beyond-review", "Example targets met. Independent validation and public approval are still required.")', ("ramp",)),
    ("the issuer cap ignores the pool limit", "or eligible > COUNT_LIMIT or", "or", ("issuer",)),
    ("a count may exceed the limit", "if not _integer(number) or number > COUNT_LIMIT:", "if not _integer(number):", ("signal", "qualifies")),
    ("true counts as the number 1", "return type(value) is int and 0 <= value <= MAX_SAFE", "return isinstance(value, int) and 0 <= value <= MAX_SAFE",
     ("lease trace", "lease stored state", "coverage", "issuer")),
    ("a stored deadline may differ from slot plus 24 hours", "and lease.expires == lease.last_slot + DAY)", "and lease.expires >= lease.last_slot)", LEASE),
    ("a stored slot may lie after the last clock reading", "and lease.last_slot <= lease.seen", "", LEASE),
    ("an issued state already past its deadline is accepted", "_require(issued_once and prior.seen < prior.expires)", "_require(issued_once)", LEASE),
    ("an off state past its deadline is refused", 'elif prior.state == "expired":', 'elif prior.state == "off" and issued_once:\n        _require(prior.seen < prior.expires)\n    elif prior.state == "expired":', LEASE + ("reach",)),
    ("95% of the highest tier is not required", ' and report["highest"] >= 95', "", ("ramp",)),
    ("a failed access route is ignored", 'report.get("allRoutes") is True', "True", ("ramp",)),
    ("the adoption check is skipped", 'if not flag("jurisdictions"):', 'if False:', ("ramp",)),
]


def wrong_copy(number: int, old: str, new: str):
    source = (HERE / "trial_v1.py").read_text()
    if source.count(old) != 1:
        raise SystemExit(f"self-test entry {number}: the text to replace occurs {source.count(old)} times in trial_v1.py")
    name = f"trial_v1_wrong_copy_{number}"
    module = types.ModuleType(name)
    sys.modules[name] = module                      # dataclasses look the module up by name
    exec(compile(source.replace(old, new), name, "exec"), module.__dict__)
    return module


def selftest(lines: list) -> int:
    control = Run(trial_v1, collect_strict=False)
    feed(control, lines)
    if control.disagreements:
        print("The unchanged port already disagrees. Run without --selftest first.")
        return 1
    present = {kind for kind, n in control.cases.items() if n}
    unnoticed = 0
    print(f"{'wrong copy of the port':<52}{'noticed':>9}  disagreements")
    for number, (label, old, new, kinds) in enumerate(WRONG_COPIES, 1):
        relevant = [kind for kind in kinds if kind in present]
        if not relevant:
            print(f"{label:<52}{'-':>9}  no line of this kind in the input")
            continue
        run = Run(wrong_copy(number, old, new), keep=0, collect_strict=False)
        feed(run, lines)
        noticed = run.disagreements > 0
        unnoticed += not noticed
        print(f"{label:<52}{'yes' if noticed else 'NO':>9}  {run.disagreements:,} of {run.total:,}")
    print("RESULT: " + ("every wrong copy that this input can reach was noticed" if not unnoticed
                        else f"{unnoticed} wrong copies went unnoticed"))
    return 1 if unnoticed else 0


# ----------------------------------------------------------------------- report

def report(run: Run, node: str | None) -> int:
    c = run.constants or {}
    print(f"input: kind {c.get('kind')}, seed {c.get('seed')}, count {c.get('count')}")
    for kind in sorted(run.cases):
        lines = f" in {run.lines[kind]:,} lines" if kind.startswith("lease") else ""
        print(f"  {kind:<22}{run.cases[kind]:>12,} compared{lines}, {run.bad[kind]:,} disagreements")
    if run.outcomes:
        print("what JavaScript answered:")
        for (kind, answer), n in sorted(run.outcomes.items()):
            print(f"  {n:>12,}  {kind}: {answer}")
    if run.js_errors:
        print("JavaScript refused these inputs with an error other than \"Invalid trial lease input\" (the port refused them too):")
        for message, n in run.js_errors.most_common():
            print(f"  {n:>8,}  {message}")
    if run.strict:
        print("Whole numbers written as 21600000.0 or 2.16e7, read the way Python's json module reads them (as floats):")
        for message, n in sorted(run.strict.items()):
            print(f"  {n:>8,}  {message}")
    if run.reach:
        r = run.reach
        print(f"reach, one-hour grid over {r['hours']} hours: {r['candidates']:,} candidate stored states, "
              f"{r['accepted']:,} accepted, {r['produced']:,} produced from a fresh state")
        print("  produced, by state: " + ", ".join(f"{k} {v:,}" for k, v in r["producedByState"].items()))
        print("  accepted but never produced:")
        for name, n in sorted(r["acceptedNeverProduced"].items()):
            print(f"  {n:>8,}  {name}, for example {show(r['examples'].get(name))}")
        print(f"  following the never-produced ones through every later check: {r['oddStatesFollowed']:,} states, "
              f"{r['oddChecks']:,} checks, {r['oddAllowed']:,} permissions")
        print("  produced but refused: " + (show(r["producedButRefused"]) if r["producedButRefused"] else "none"))
    if run.disagreements:
        oracle = Oracle(node) if node else None
        for kind, found in run.examples.items():
            print(f"DISAGREEMENT in {kind}: {run.bad[kind]:,} in total, showing {len(found)}")
            for function, args, js, py in found:
                if oracle and function in PORT:
                    args, js, py = reduce(run.rules, oracle, function, args)
                print(f"  input      {show(args)}")
                print(f"  JavaScript {show(js)}")
                print(f"  Python     {show(py)}")
        if oracle:
            oracle.close()
        else:
            print("(inputs are shown as found; pass --node PATH to reduce them)")
    if run.total == run.cases["constants"] and not run.disagreements:
        print("RESULT: nothing was compared")
        return 2
    print(f"RESULT: {run.disagreements:,} disagreements in {run.total:,} comparisons")
    return 1 if run.disagreements else 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Replay lease-fuzz.cjs output through the Python port.")
    parser.add_argument("--node")
    parser.add_argument("--show", type=int, default=5)
    parser.add_argument("--selftest", action="store_true")
    options = parser.parse_args()
    if options.selftest:
        lines = [raw for raw in sys.stdin if raw.strip()]
        if not lines:
            print("RESULT: no input")
            return 2
        try:
            return selftest(lines)
        except Incomplete as error:
            print(f"INCOMPLETE INPUT: {error}.")
            return 2
    run = Run(trial_v1, keep=options.show)
    try:
        feed(run, sys.stdin)
    except Incomplete as error:
        report(run, options.node)
        print(f"INCOMPLETE INPUT: {error}. The result above does not count.")
        return 2
    return report(run, options.node)


if __name__ == "__main__":
    sys.exit(main())
