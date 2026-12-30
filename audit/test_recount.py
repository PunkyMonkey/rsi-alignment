"""Independent arithmetic and format tests. Run with python3 -B audit/test_recount.py."""
import io
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from recount import EXAMPLE_DAY, EXAMPLE_TIP, fingerprint, load_history, verify

ROOT = Path(__file__).resolve().parents[1]


def record(day, cast, off, previous, *, largest=20):
    row = dict(day=day, eligible=100, cast=cast, off=off, largest=largest, previous=previous)
    row["tip"] = fingerprint(row)
    return row


class Review(unittest.TestCase):
    def setUp(self):
        with (ROOT / "audit/example.json").open("rb") as stream:
            self.rows = load_history(stream)

    def test_example(self):
        self.assertEqual(verify(self.rows, EXAMPLE_DAY, EXAMPLE_TIP), "ON")

    def test_cli_checks_the_supplied_file_day_and_tip(self):
        first = record(1, 20, 12, "0" * 64)
        last = record(2, 20, 12, first["tip"])
        with TemporaryDirectory() as directory:
            path = Path(directory) / "totals.json"
            path.write_text(json.dumps([first, last]), encoding="utf-8")

            def recount(day, tip):
                return subprocess.run(
                    [sys.executable, "-B", "audit/recount.py", path, "--day", str(day), "--tip", tip],
                    cwd=ROOT, capture_output=True, text=True, timeout=10,
                )

            result = recount(2, last["tip"])
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("Trial result OFF", result.stdout)
            for day, tip, reason in [(3, last["tip"], "day or chain"), (2, first["tip"], "checkpoint")]:
                with self.subTest(reason=reason):
                    result = recount(day, tip)
                    self.assertEqual(result.returncode, 1)
                    self.assertEqual(result.stdout, "")
                    self.assertIn(reason, result.stderr)

    def test_truncation_old_anchor_and_rewriting(self):
        for rows in (self.rows[:1], self.rows[::-1], self.rows * 2):
            with self.assertRaises(ValueError):
                verify(rows, EXAMPLE_DAY, EXAMPLE_TIP)
        with self.assertRaises(ValueError):
            verify(self.rows, EXAMPLE_DAY + 1, EXAMPLE_TIP)
        self.rows[-1]["off"] += 1
        with self.assertRaisesRegex(ValueError, "fingerprint"):
            verify(self.rows, EXAMPLE_DAY, EXAMPLE_TIP)
        self.rows[-1]["tip"] = fingerprint(self.rows[-1])
        with self.assertRaisesRegex(ValueError, "checkpoint"):
            verify(self.rows, EXAMPLE_DAY, EXAMPLE_TIP)

    def test_pinned_final_day_still_requires_every_earlier_record(self):
        first, second = self.rows
        last = record(EXAMPLE_DAY + 1, 20, 12, EXAMPLE_TIP)
        self.assertEqual(verify([first, second, last], last["day"], last["tip"]), "ON")
        for partial in ([second, last], [first, last]):
            with self.assertRaisesRegex(ValueError, "day or chain discontinuity"):
                verify(partial, last["day"], last["tip"])

    def test_earlier_issuer_share_still_matters_after_returning_to_the_cap(self):
        first = record(1, 20, 12, "0" * 64, largest=21)
        last = record(2, 20, 12, first["tip"])
        with self.assertRaisesRegex(ValueError, "issuer above the trial cap"):
            verify([first, last], 2, last["tip"])

    def test_malformed_or_inconsistent_aggregates(self):
        with self.assertRaises(ValueError):
            load_history(io.BytesIO(b'[{"off":1,"off":2}]'))
        for patch in ({"cast": False}, {"off": 1.0}, {"off": 20}, {"eligible": 0},
                      {"largest": 21}, {"cast": -1}, {"name": "private"}, {"day": 20820}):
            bad = {**self.rows[-1], **patch}
            bad["tip"] = fingerprint(bad)
            with self.assertRaises(ValueError):
                verify([self.rows[0], bad], EXAMPLE_DAY, bad["tip"])

    def test_confirmed_pause_cannot_restart(self):
        rows = []
        for day, off in enumerate([12, 12, 0, 0], 1):
            rows.append(record(day, 20, off, rows[-1]["tip"] if rows else "0" * 64))
        self.assertEqual(verify(rows, 4, rows[-1]["tip"]), "OFF")

    def test_portable_decision_vectors(self):
        vectors = json.loads((ROOT / "core/vectors.json").read_bytes())
        self.assertEqual(vectors["version"], "trial-v1")
        for case in vectors["decisions"]:
            with self.subTest(case=case["case"]):
                rows = []
                for day, eligible, cast, off in case["days"]:
                    self.assertEqual(eligible, 100)
                    rows.append(record(day, cast, off, rows[-1]["tip"] if rows else "0"*64))
                last = rows[-1]
                if case["result"] == "PENDING":
                    with self.assertRaises(ValueError):
                        verify(rows, last["day"], last["tip"])
                else:
                    self.assertEqual(verify(rows, last["day"], last["tip"]), case["result"])

    def test_compare_all_5151_counts_with_javascript(self):
        vectors = subprocess.check_output(
            ["node", "tests/support/tally-vectors.cjs"], cwd=ROOT, timeout=30
        ).splitlines()
        first = record(1, 20, 12, "0" * 64)
        expected = {(cast, off) for cast in range(101) for off in range(cast + 1)}
        for line in vectors:
            cast, off, tip, result = json.loads(line)
            expected.remove((cast, off))
            second = record(2, cast, off, first["tip"])
            self.assertEqual(verify([first, second], 2, tip), result, (cast, off))
        self.assertFalse(expected)


if __name__ == "__main__":
    unittest.main(verbosity=2)
