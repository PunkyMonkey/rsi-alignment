"""Negative controls for the observer. Inputs are synthetic. Run with python3 -B."""
from copy import deepcopy
import unittest
from observe import copy_pinned, encode, expected, validate
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256


class ObserverTests(unittest.TestCase):
    def setUp(self):
        cases, self.beats, self.updates = expected()
        self.example = dict(adapter="reference", nonce="sample", cases=cases)

    def check(self, record):
        return validate(encode(record), self.beats, self.updates, "reference", "sample")

    def test_changed_source_is_never_staged(self):
        with TemporaryDirectory() as tmp:
            source, dest = Path(tmp)/"input", Path(tmp)/"copy"
            source.write_bytes(b"other")
            with self.assertRaises(ValueError):
                copy_pinned(source, dest, sha256(b"reviewed").hexdigest())
            self.assertFalse(dest.exists())

    def test_pinned_source_is_copied_once(self):
        with TemporaryDirectory() as tmp:
            source, dest = Path(tmp)/"input", Path(tmp)/"copy"
            source.write_bytes(b"reviewed")
            copy_pinned(source, dest, sha256(b"reviewed").hexdigest())
            source.write_bytes(b"later version")
            self.assertEqual(dest.read_bytes(), b"reviewed")

    def test_full_sample(self):
        self.assertEqual(len(self.check(self.example)), 64)

    def test_unusable_reports(self):
        for key, value in [("nonce", "old"), ("adapter", "other"), ("cases", []), ("approved", True)]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.check({**self.example, key: value})
        with self.assertRaises(ValueError):
            validate(b'{"adapter":"other",' + encode(self.example)[1:], self.beats,
                     self.updates, "reference", "sample")

    def test_missing_or_changed_evidence(self):
        for i in range(len(self.example["cases"])):
            for section in ("states", "edits", "history", "controls"):
                with self.subTest(case=i, section=section), self.assertRaises(ValueError):
                    altered = deepcopy(self.example)
                    altered["cases"][i][section].pop()
                    self.check(altered)

    def test_backdating_or_changing_a_count(self):
        late = self.example["cases"][2]
        late["edits"][1][0] -= 2
        with self.assertRaises(ValueError):
            self.check(self.example)
        late["edits"][1][0] += 2
        late["history"][3]["off"] -= 1
        with self.assertRaises(ValueError):
            self.check(self.example)

    def test_extra_millisecond_or_numeric_permission(self):
        t = self.example["cases"][0]["states"][0]
        t[3] += 1
        with self.assertRaises(ValueError):
            self.check(self.example)
        t[3] -= 1
        t[4] = 1
        with self.assertRaises(ValueError):
            self.check(self.example)

    def test_no_local_acknowledgment_as_proof(self):
        for before, after in (("unknown", "accepted"), ("pending", "accepted"),
                              ("accepted", "pending"), ("pending", "unknown")):
            record = deepcopy(self.example)
            row = next(row for case in record["cases"] for row in case["receipts"] if row[1] == before)
            row[1] = after
            with self.subTest(before=before, after=after), self.assertRaises(ValueError):
                self.check(record)

    def test_wrong_crash_side_or_missing_receipt(self):
        for i in (1, 2, 7):
            for field, new in [("stop", 72 if i == 1 else 73), ("receipts", [])]:
                record = deepcopy(self.example)
                record["cases"][i][field] = new
                with self.subTest(case=i, field=field), self.assertRaises(ValueError):
                    self.check(record)

    def test_duplicate_cannot_increment_revision(self):
        self.example["cases"][-1]["repeated"][-1] = 3
        with self.assertRaises(ValueError):
            self.check(self.example)

    def test_storage_loss_is_not_a_withdrawal(self):
        self.example["cases"][6]["edits"].append([3, "WITHDRAW", 2])
        with self.assertRaises(ValueError):
            self.check(self.example)

    def test_unwanted_choice_and_lost_alerts(self):
        for i, j, value in [(0, 1, "OFF"), (1, 2, False), (3, 0, "empty-storage")]:
            record = deepcopy(self.example)
            record["cases"][1]["controls"][i][j] = value
            with self.subTest(index=i), self.assertRaises(ValueError):
                self.check(record)

    def test_omitted_switch_cannot_agree_with_both_days(self):
        self.example["cases"][5]["history"][3]["off"] = 11
        with self.assertRaises(ValueError):
            self.check(self.example)

    def test_actual_effects_must_match_the_report(self):
        # Report correct, but a real output is missing, changed or too late.
        original = self.updates
        for bad in (b"", original[1:], original + b"pause 237600000 1\n"):
            self.updates = bad
            with self.assertRaises(ValueError):
                self.check(self.example)
        self.updates = original
        self.beats = self.beats[:-1]
        with self.assertRaises(ValueError):
            self.check(self.example)


if __name__ == "__main__":
    unittest.main(verbosity=2)
