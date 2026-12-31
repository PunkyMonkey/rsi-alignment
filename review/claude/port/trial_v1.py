"""Trial policy v1, written a second time in Python.

Independent review tooling. Written from the published rules, then compared
with core/policy.cjs on random inputs (see README.md in this folder). It reads
no keys, files or network, grants nothing and changes no rule.

Sources: docs/VERIFICATION.md ("Trial authorization", "Clock and failure
behavior"), INDUSTRY.md ("Adapter contract"), CONTRIBUTING.md ("Working with
the rules"), docs/ACTIVATION.md and core/vectors.json.

Where those documents do not settle a behaviour, the code says UNSPECIFIED and
follows core/policy.cjs so that the comparison stays meaningful.

Numbers are exact integers. A float, a bool or a string is never a count or a
time, even when its value looks whole. Invalid lease input raises ValueError.
"""
from __future__ import annotations

import calendar
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Optional

HOUR = 3_600_000
DAY = 24 * HOUR
STEP = 6 * HOUR                                           # providers check every six hours
SUNSET = calendar.timegm((2046, 1, 1, 0, 0, 0)) * 1000    # end of 31 December 2045, UTC
REVIEW = 90 * DAY
SEATS = 12
QUORUM = 8

# UNSPECIFIED: the largest integer the JavaScript interface carries exactly.
# Nothing in the documents sets an upper bound on a time or a count.
MAX_SAFE = 2 ** 53 - 1
COUNT_LIMIT = MAX_SAFE // 100

STATES = ("new", "issued", "off", "fault", "expired")
SIGNALS = (None, "ON", "OFF")


def _integer(value: Any) -> bool:
    return type(value) is int and -MAX_SAFE <= value <= MAX_SAFE


def _time(value: Any) -> bool:
    return type(value) is int and 0 <= value <= MAX_SAFE


# ---------------------------------------------------------------- daily counts

def _counts(row: Any) -> Optional[tuple[int, int, int]]:
    """(off, cast, eligible) when the row is a possible count, otherwise None."""
    if not isinstance(row, Mapping):
        return None
    off, cast, eligible = row.get("off"), row.get("cast"), row.get("eligible")
    for number in (off, cast, eligible):
        if not _integer(number) or number > COUNT_LIMIT:
            return None
    # UNSPECIFIED: an empty eligible pool is an impossible count, not a quiet day.
    if not 0 <= off <= cast <= eligible or eligible == 0:
        return None
    return off, cast, eligible


def qualifies(row: Any) -> bool:
    """One daily count meets both pause conditions.

    Participation must be above 15% of the eligible pool. At least 60% of the
    active choices must be OFF. An impossible count never qualifies.
    """
    counts = _counts(row)
    if counts is None:
        return False
    off, cast, eligible = counts
    return 100 * cast > 15 * eligible and 100 * off >= 60 * cast


def issuer_allowed(eligible: Any, largest: Any) -> bool:
    """No issuer holds more than 20% of the eligible credentials."""
    if not _time(eligible) or eligible > COUNT_LIMIT or not _time(largest):
        return False
    # UNSPECIFIED: a pool without any issuer fails, so fewer than five eligible people always fail.
    return largest > 0 and 5 * largest <= eligible


def trial_signal(days: Any) -> str:
    """ON, OFF or PENDING for a history of daily counts.

    The trial starts from an assumed ON. Two qualifying counts in a row pause
    it, and the pause holds for the rest of the history. A missing, skipped or
    impossible count gives PENDING, which can never renew a lease.
    """
    # UNSPECIFIED: fewer than two days is PENDING, not ON.
    if isinstance(days, (str, bytes)) or not isinstance(days, Sequence) or len(days) < 2:
        return "PENDING"
    expected = None
    streak = 0
    paused = False
    for row in days:
        if _counts(row) is None:
            return "PENDING"
        day = row.get("day")
        # UNSPECIFIED: day numbers start at 1.
        if not _time(day) or day < 1 or (expected is not None and day != expected):
            return "PENDING"
        expected = day + 1
        streak = streak + 1 if qualifies(row) else 0
        paused = paused or streak >= 2
    return "OFF" if paused else "ON"


# ---------------------------------------------------------------------- lease

@dataclass(frozen=True)
class Lease:
    """What a provider remembers between checks. The default is a fresh trial."""

    state: Any = "new"
    seen: Any = 0          # latest clock reading observed, in ms
    last_slot: Any = -1    # start of the slot of the last accepted ON, -1 before the first
    expires: Any = 0       # deadline of the current lease, 0 before the first


@dataclass(frozen=True)
class Check:
    """Result of one check. `allowed` answers for the instant `now` only."""

    lease: Lease
    event: str             # UNSPECIFIED names: renewed, already-applied, withheld
    allowed: bool


FRESH = Lease()


def _require(condition: bool) -> None:
    if not condition:
        raise ValueError("Invalid trial lease input")


def _has_lease(lease: Lease) -> bool:
    """The record describes a lease issued in some six-hour slot."""
    return (_time(lease.last_slot) and lease.last_slot % STEP == 0
            and lease.last_slot <= lease.seen
            and lease.expires == lease.last_slot + DAY)


def _never_issued(lease: Lease) -> bool:
    return type(lease.last_slot) is int and lease.last_slot == -1 and lease.expires == 0


def _validate(prior: Any, now: Any, signal: Any) -> None:
    # UNSPECIFIED: none of these consistency rules is in the documents.
    _require(isinstance(prior, Lease))
    _require(_time(now) and now + DAY <= MAX_SAFE)
    _require(_time(prior.seen) and _time(prior.expires))
    _require(type(prior.state) is str and prior.state in STATES)
    # UNSPECIFIED: a signal other than ON, OFF or None is an error, not a missing signal.
    _require(signal is None or (type(signal) is str and signal in SIGNALS))
    issued_once = _has_lease(prior)
    _require(issued_once or _never_issued(prior))
    if prior.state == "new":
        _require(not issued_once)
    elif prior.state == "issued":
        _require(issued_once and prior.seen < prior.expires)
    elif prior.state == "expired":
        _require(prior.seen >= prior.expires)


def advance_lease(prior: Lease, now: int, signal: Optional[str]) -> Check:
    """One provider check at clock reading `now` with already verified evidence.

    `signal` is ON or OFF when the adapter verified the evidence, and None when
    evidence is missing or failed verification.

    - A new trial starts without permission.
    - A clock reading earlier than one already observed is a fault. Final.
    - At the deadline the lease has expired. Final. Expiry is checked before
      any evidence, so a signal arriving exactly at the deadline is too late.
    - OFF stops renewals. The current lease runs to its deadline.
    - ON issues a lease that ends 24 hours after the start of its six-hour
      slot. A second ON in the same slot cannot move the deadline.
    - Missing evidence adds no time.
    """
    _validate(prior, now, signal)
    seen = max(prior.seen, now)
    state, last_slot, expires = prior.state, prior.last_slot, prior.expires
    event = "withheld"

    # UNSPECIFIED: an earlier clock wins over expiry, so an expired lease reports fault.
    # UNSPECIFIED: an equal clock reading is not a rollback.
    if state == "fault" or now < prior.seen:
        state = "fault"
    elif state != "new" and now >= expires:
        state = "expired"
    # UNSPECIFIED: OFF before any lease is recorded as off with no deadline.
    # The next check then reports expired although nothing was ever issued.
    elif state == "off" or signal == "OFF":
        state = "off"
    elif signal == "ON":
        slot = now - now % STEP
        if slot > last_slot:
            state, last_slot, expires, event = "issued", slot, slot + DAY, "renewed"
        else:
            event = "already-applied"

    allowed = state in ("issued", "off") and now < expires
    return Check(Lease(state, seen, last_slot, expires), event, allowed)


# ------------------------------------------------------------------- coverage

def coverage_floor_hundredths(tested_lower: Any, total_upper: Any) -> Optional[int]:
    """Tested share in hundredths of a percent, rounded down. None when unknown."""
    if not _time(tested_lower) or not _time(total_upper) or total_upper == 0:
        return None
    # UNSPECIFIED: more tested than the stated total is unknown, not 100%.
    # UNSPECIFIED: tested capacity above MAX_SAFE // 10000 units is unknown.
    if tested_lower > total_upper or tested_lower * 10000 > MAX_SAFE:
        return None
    return tested_lower * 10000 // total_upper


def coverage_floor(tested_lower: Any, total_upper: Any) -> Optional[float]:
    """Tested share in percent with two decimals, never rounded up."""
    hundredths = coverage_floor_hundredths(tested_lower, total_upper)
    return None if hundredths is None else hundredths / 100


# ------------------------------------------------------------------ readiness

@dataclass(frozen=True)
class Stage:
    stage: str
    reason: str


def _percent(value: Any) -> bool:
    # The comparison is false for NaN and the infinities. math.isfinite would raise on an integer above 1e308.
    return type(value) in (int, float) and 0 <= value <= 100


def _field(report: Any, name: str) -> Any:
    return report.get(name) if isinstance(report, Mapping) else None


def _audited(report: Any, day: int) -> bool:
    """An independent audit for exactly this day with a usable overall share."""
    reported = _field(report, "day")
    return (day >= 0 and type(reported) in (int, float) and reported == day
            and _field(report, "independent") is True and _percent(_field(report, "overall")))


def assess_ramp(reports: Any, today: Any, checks: Any) -> Stage:
    """Stress-test milestones only: locked, pilot, rehearsal or review.

    No result activates anything or authorizes a lease. A missing, repeated or
    failing day is never filled in.
    """
    if isinstance(reports, (str, bytes)) or not isinstance(reports, Sequence) \
            or not _time(today) or len(reports) == 0:
        return Stage("locked", "No current audit.")
    window = list(reports[-180:])
    latest = window[-1]
    flag = lambda name: isinstance(checks, Mapping) and checks.get(name) is True
    if not _audited(latest, today):
        return Stage("locked", "Current coverage is unknown.")
    if not flag("seed") or latest["overall"] < 20 or not flag("pilot"):
        return Stage("locked", "Reach 20% tested coverage and pass the pilot checks.")
    if len(window) != 180 or not all(
            _audited(report, today - 179 + index) and report["overall"] >= 60
            for index, report in enumerate(window)):
        return Stage("pilot", "Sustain at least 60% tested coverage for 180 consecutive days.")
    if not flag("jurisdictions"):
        return Stage("pilot", "Two jurisdictions must adopt the lease rule.")
    if not all(report["overall"] >= 95 and _percent(report.get("highest")) and report["highest"] >= 95
               for report in window):
        return Stage("rehearsal", "Test 95% of all frontier compute and 95% of the highest tier for 180 days.")
    if not all(report.get("allRoutes") is True for report in window):
        return Stage("rehearsal", "Free, accessible verification and withdrawal must reach every group.")
    if not all(_percent(report.get("worldwide")) and report["worldwide"] >= 99
               and _percent(report.get("weakest")) and 95 <= report["weakest"] <= report["worldwide"]
               for report in window):
        return Stage("rehearsal", "Check 99% completion worldwide and 95% in every audited group for 180 days.")
    return Stage("review", "Example targets met. Independent validation and public approval are still required.")
