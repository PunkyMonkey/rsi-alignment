"""Fixed synthetic observations for the independent queue check."""
import subprocess
import sys
import unittest
from pathlib import Path

from check_queue import verify


def trace():
    return [
        dict(queuedMs=0, runMs=0, expiresMs=86400000, reopened=False, coveredRan=True, protectedRan=True),
        dict(queuedMs=0, runMs=86399999, expiresMs=86400000, reopened=False, coveredRan=True, protectedRan=True),
        dict(queuedMs=0, runMs=86400000, expiresMs=86400000, reopened=False, coveredRan=False, protectedRan=True),
        dict(queuedMs=0, runMs=86400001, expiresMs=86400000, reopened=True, coveredRan=False, protectedRan=True),
    ]


class QueueReview(unittest.TestCase):
    def test_expiry_and_reopen(self):
        verify(trace())

    def test_reject_missing_reordered_or_extra_observations(self):
        rows = trace()
        for bad in (None, {}, rows[:2] + rows[3:], rows[::-1], rows + rows[:1]):
            with self.assertRaises(ValueError):
                verify(bad)

    def test_wrong_time_outcome_or_type_names_the_first_bad_field(self):
        for index, field, value in (
            (0, "queuedMs", False), (0, "runMs", 0.0), (0, "protectedRan", 1),
            (1, "coveredRan", False), (2, "coveredRan", True), (3, "coveredRan", True),
            (2, "protectedRan", False), (3, "reopened", False), (3, "expiresMs", 86400001),
            (1, "queuedMs", 86399999), (2, "runMs", 86400001),
        ):
            with self.subTest(index=index, field=field):
                rows = trace()
                rows[index][field] = value
                with self.assertRaisesRegex(ValueError, f"observation {index + 1}.*{field}"):
                    verify(rows)

    def test_reject_missing_or_extra_fields(self):
        rows = trace()
        rows[2].pop("coveredRan")
        with self.assertRaises(ValueError):
            verify(rows)
        rows = trace()
        rows[0]["name"] = "private"
        with self.assertRaises(ValueError):
            verify(rows)

    def test_cli_rejects_ambiguous_json_without_printing_success(self):
        result = subprocess.run(
            [sys.executable, "-B", Path(__file__).with_name("check_queue.py")],
            input=b'[{"runMs":0,"runMs":1}]', capture_output=True, timeout=5,
        )
        self.assertEqual(result.returncode, 1)
        self.assertIn(b"duplicate JSON field", result.stderr)
        self.assertEqual(result.stdout, b"")


if __name__ == "__main__":
    unittest.main(verbosity=2)
