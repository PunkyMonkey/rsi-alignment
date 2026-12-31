"""Run the portable trial-v1 examples through the Python port.

    python3 -B review/claude/port/test_vectors.py

Reads core/vectors.json and the worked examples in the documents. Synthetic
numbers only. Nothing here changes a rule.
"""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import trial_v1 as rules  # noqa: E402

ROOT = Path(__file__).resolve().parents[3]
VECTORS = json.loads((ROOT / "core/vectors.json").read_bytes())
HOUR = rules.HOUR


def rows(days, columns=VECTORS["dailyColumns"]):
    return [dict(zip(columns, day)) for day in days]


def day(number, eligible, cast, off):
    return {"day": number, "eligible": eligible, "cast": cast, "off": off}


class Vectors(unittest.TestCase):
    def test_file_layout(self):
        self.assertEqual(VECTORS["version"], "trial-v1")
        self.assertEqual(VECTORS["dailyColumns"], ["day", "eligible", "cast", "off"])
        self.assertEqual(VECTORS["leaseColumns"], ["hour", "verifiedSignal", "allowed", "expiryHour", "state"])
        self.assertEqual(len(VECTORS["decisions"]), 6)
        self.assertEqual(len(VECTORS["leases"]), 5)

    def test_every_decision_example(self):
        seen = set()
        for case in VECTORS["decisions"]:
            with self.subTest(case=case["case"]):
                self.assertEqual(rules.trial_signal(rows(case["days"])), case["result"])
                seen.add(case["result"])
        self.assertEqual(seen, {"ON", "OFF", "PENDING"})

    def test_every_lease_example(self):
        # Hours count from a six-hour boundary. Each trace starts from a fresh state.
        states = set()
        for case in VECTORS["leases"]:
            lease = rules.FRESH
            for hour, signal, allowed, expiry_hour, state in case["steps"]:
                with self.subTest(case=case["case"], hour=hour):
                    check = rules.advance_lease(lease, hour * HOUR, signal)
                    self.assertEqual((check.allowed, check.lease.expires, check.lease.state),
                                     (allowed, expiry_hour * HOUR, state))
                    lease = check.lease
                    states.add(state)
        self.assertEqual(states, set(rules.STATES))


class Documents(unittest.TestCase):
    def test_constants(self):
        self.assertEqual((rules.HOUR, rules.DAY, rules.STEP), (3_600_000, 86_400_000, 21_600_000))
        self.assertEqual((rules.SEATS, rules.QUORUM, rules.REVIEW), (12, 8, 90 * rules.DAY))
        self.assertEqual(rules.SUNSET, 2_398_377_600_000)  # 2046-01-01T00:00:00Z

    def test_example_tally_in_the_verification_guide(self):
        # 100 eligible, 11 others OFF and 8 others ON.
        self.assertFalse(rules.qualifies(day(1, 100, 20, 11)))   # 55%
        self.assertTrue(rules.qualifies(day(1, 100, 20, 12)))    # 60%
        self.assertFalse(rules.qualifies(day(1, 100, 19, 11)))   # 57.9%
        # Withdrawing between two cutoffs breaks the streak.
        self.assertEqual(rules.trial_signal([day(1, 100, 20, 12), day(2, 100, 19, 11)]), "ON")
        self.assertEqual(rules.trial_signal([day(1, 100, 20, 12), day(2, 100, 20, 12)]), "OFF")

    def test_participation_is_strict_and_off_share_is_inclusive(self):
        for cast in range(101):
            for off in range(cast + 1):
                self.assertEqual(rules.qualifies(day(1, 100, cast, off)), cast >= 16 and 5 * off >= 3 * cast)

    def test_issuer_cap(self):
        self.assertTrue(rules.issuer_allowed(100, 20))
        self.assertFalse(rules.issuer_allowed(100, 21))
        self.assertTrue(rules.issuer_allowed(5, 1))
        self.assertFalse(rules.issuer_allowed(4, 1))
        self.assertFalse(rules.issuer_allowed(0, 0))

    def test_clock_table_in_the_verification_guide(self):
        # The simulator starts with 24 hours left on an existing lease.
        lease = rules.Lease("issued", 0, 0, 24 * HOUR)
        table = [(6, "ON", 24, "issued"), (12, None, 18, "issued"), (18, "OFF", 12, "off"),
                 (24, "ON", 6, "off"), (30, None, 0, "expired")]
        for hour, signal, remaining, state in table:
            check = rules.advance_lease(lease, hour * HOUR, signal)
            lease = check.lease
            self.assertEqual(((lease.expires - hour * HOUR) // HOUR, lease.state), (remaining, state))
            self.assertEqual(check.allowed, remaining > 0)

    def test_deadline_to_the_millisecond(self):
        # INDUSTRY.md, "What if a job waits in a queue?": a covered job runs
        # 1 ms before expiry and is blocked at expiry and after.
        issued = rules.advance_lease(rules.FRESH, 0, "ON").lease
        self.assertTrue(rules.advance_lease(issued, rules.DAY - 1, None).allowed)
        at_expiry = rules.advance_lease(issued, rules.DAY, None)
        self.assertEqual((at_expiry.allowed, at_expiry.lease.state), (False, "expired"))
        self.assertFalse(rules.advance_lease(at_expiry.lease, rules.DAY + 1, "ON").allowed)

    def test_the_window_ends_24_hours_after_its_slot_began(self):
        check = rules.advance_lease(rules.FRESH, 5 * HOUR + 1234, "ON")
        self.assertEqual((check.event, check.lease.expires), ("renewed", 24 * HOUR))
        again = rules.advance_lease(check.lease, 5 * HOUR + 5000, "ON")
        self.assertEqual((again.event, again.lease.expires), ("already-applied", 24 * HOUR))

    def test_invalid_lease_input_is_refused(self):
        for now in (-1, 0.5, "0", None, True, rules.MAX_SAFE, rules.MAX_SAFE - rules.DAY + 1):
            with self.assertRaises(ValueError):
                rules.advance_lease(rules.FRESH, now, "ON")
        for signal in ("PENDING", "review", "on", False, 0, {}):
            with self.assertRaises(ValueError):
                rules.advance_lease(rules.FRESH, 0, signal)
        for lease in (rules.Lease("issued"), rules.Lease(expires=1), rules.Lease(last_slot=0),
                      rules.Lease(seen=-1), rules.Lease("bogus"), {"state": "new"}, None):
            with self.assertRaises(ValueError):
                rules.advance_lease(lease, 0, "ON")
        self.assertEqual(rules.advance_lease(rules.FRESH, rules.MAX_SAFE - rules.DAY, None).lease.state, "new")

    def test_coverage_examples_in_the_activation_guide(self):
        self.assertEqual(rules.coverage_floor(95, 100), 95)
        self.assertEqual(rules.coverage_floor(95, 110), 86.36)      # 95 of 100 to 110 units
        self.assertEqual(rules.coverage_floor_hundredths(94999, 100000), 9499)
        self.assertEqual(rules.coverage_floor(0, 100), 0)
        for bounds in ((0, 0), (101, 100), (-1, 100), (95, None), (95, 100.0), (95.0, 100), (True, 1)):
            self.assertIsNone(rules.coverage_floor(*bounds))

    def test_readiness_never_goes_past_review(self):
        checks = {"seed": True, "pilot": True, "jurisdictions": True}
        good = [{"day": i + 1, "independent": True, "overall": 95, "highest": 95, "allRoutes": True,
                 "worldwide": 99, "weakest": 95} for i in range(180)]
        self.assertEqual(rules.assess_ramp(good, 180, checks).stage, "review")
        self.assertEqual(rules.assess_ramp(good, 181, checks).stage, "locked")
        self.assertEqual(rules.assess_ramp(good[1:], 180, checks).stage, "pilot")
        self.assertEqual(rules.assess_ramp(good, 180, {**checks, "jurisdictions": 1}).stage, "pilot")
        self.assertEqual(rules.assess_ramp([{**r, "weakest": 88} for r in good], 180, checks).stage, "rehearsal")
        self.assertEqual(rules.assess_ramp([], 180, checks).stage, "locked")
        stages = {rules.assess_ramp(good[:n], n, checks).stage for n in range(1, 181)}
        self.assertEqual(stages, {"pilot", "review"})


class HugeNumbers(unittest.TestCase):
    def test_integers_beyond_any_javascript_number_are_refused_without_an_error(self):
        # JSON may carry a longer integer than JavaScript can hold. Python reads it exactly.
        huge = 10 ** 400
        checks = {"seed": True, "pilot": True, "jurisdictions": True}
        self.assertEqual(rules.assess_ramp([{"day": 1, "independent": True, "overall": huge}], 1, checks).stage, "locked")
        self.assertFalse(rules.qualifies(day(1, huge, huge, huge)))
        self.assertFalse(rules.issuer_allowed(huge, 1))
        self.assertIsNone(rules.coverage_floor(huge, huge))
        with self.assertRaises(ValueError):
            rules.advance_lease(rules.FRESH, huge, "ON")


if __name__ == "__main__":
    unittest.main(verbosity=2)
