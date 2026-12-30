"""Negative controls for running-job evidence. Synthetic inputs only."""
from copy import deepcopy
import unittest
from flight import STEPS, check
from observe import encode


class FlightChecks(unittest.TestCase):
    def setUp(self):
        self.report = {name: dict(starts=1, steps=list(steps), protected=list(range(-3, 3)),
                                  restart=[False, "expired", 24 * 3600 * 1000])
                       for name, steps in STEPS.items()}

    def test_matching_report(self):
        self.assertEqual(len(check(encode(self.report))), 64)

    def test_control_must_show_why_dispatch_alone_is_insufficient(self):
        self.report["unguarded"]["steps"] = [-3, -2, -1]
        with self.assertRaises(ValueError):
            check(encode(self.report))

    def test_change_to_any_guarded_result_is_detected(self):
        for name in self.report.keys() - {"unguarded"}:
            for key, value in [("starts", True), ("steps", [-3, -2, -1, 0]),
                               ("protected", [-3, -2, -1, 1, 2]),
                               ("restart", [False, "expired", 86400001]),
                               ("restart", [True, "issued", 86400000])]:
                with self.subTest(mode=name, field=key), self.assertRaises(ValueError):
                    changed = deepcopy(self.report)
                    changed[name][key] = value
                    check(encode(changed))

    def test_missing_variant(self):
        del self.report["jump-freeze"]
        with self.assertRaises(ValueError):
            check(encode(self.report))


if __name__ == "__main__":
    unittest.main()
