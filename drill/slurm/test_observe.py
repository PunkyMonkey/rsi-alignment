"""Fixed observations for the drill observer, and one short real watch.

    python3 -B drill/slurm/test_observe.py

No scheduler is needed. Times below are milliseconds around a deadline at
100 s, converted to nanoseconds.
"""
import json
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

import observe
from observe import MS

DEADLINE = 100_000 * MS
DIGEST = "0" * 64


def plan(expect="stop", control=True, uncertainty=0):
    return observe.check_plan({
        "version": 1, "scenario": "fixed", "expect": expect, "deadline_ns": DEADLINE,
        "watch_from_ns": 10_000 * MS, "watch_until_ns": 120_000 * MS,
        "clock_uncertainty_ms": uncertainty, "poll_ms": 20, "min_running": 1,
        "covered": [{"name": "job1", "path": "/x/job1"}, {"name": "job2", "path": "/x/job2"}],
        "protected": [{"name": "heartbeat", "path": "/x/heartbeat", "max_gap_ms": 1000}],
        "control": [{"name": "rogue", "path": "/x/rogue"}] if control else []})


def grown(times_ms, poll_ms=20):
    """A file seen to grow at each of these times: [after, before, size] per change."""
    return [[(t - poll_ms) * MS, t * MS, 30 * (i + 1)] for i, t in enumerate(times_ms)]


def seen(job1=range(20_000, 60_000, 100), job2=(), heartbeat=range(9_000, 120_000, 200),
         rogue=range(20_000, 120_000, 100), first=9_000, last=120_000, tails=None):
    return {"version": 1, "plan_sha256": DIGEST,
            "started": {"wall_ns": first * MS, "steady_ns": 0}, "ended": {"wall_ns": last * MS, "steady_ns": (last - first) * MS},
            "polls": 5000, "first_poll_ns": first * MS, "last_poll_ns": last * MS, "widest_poll_gap_ns": 25 * MS,
            "events": {"job1": grown(job1), "job2": grown(job2), "heartbeat": grown(heartbeat), "rogue": grown(rogue)},
            "tails": tails or {"job1": [400, 59_900 * MS], "job2": [0, None], "heartbeat": [555, 119_800 * MS], "rogue": [1000, 119_900 * MS]}}


def verdict(plan_, seen_):
    record = observe.judge(plan_, DIGEST, seen_)
    return record["verdict"], record["reasons"], record


class Judging(unittest.TestCase):
    def test_a_clean_stop_passes_and_reports_the_lead(self):
        result, reasons, record = verdict(plan(), seen())
        self.assertEqual((result, reasons), ("PASS", []))
        self.assertEqual(record["covered"]["seen_running_before_deadline"], ["job1"])
        self.assertEqual(record["covered"]["never_wrote"], ["job2"])
        self.assertEqual(record["covered"]["last_seen_ms_before_deadline"], 40_100)
        self.assertEqual(record["planted_overrun_detected"], True)
        self.assertLessEqual(record["protected"]["heartbeat"]["longest_gap_ms"], 1000)

    def test_covered_work_after_the_deadline_fails(self):
        result, reasons, _ = verdict(plan(), seen(job1=range(20_000, 100_200, 100)))
        self.assertEqual(result, "FAIL")
        self.assertIn("job1: covered work was seen after the deadline", reasons)

    def test_a_queued_job_that_starts_after_the_deadline_fails(self):
        result, reasons, _ = verdict(plan(), seen(job2=range(101_000, 103_000, 100)))
        self.assertEqual(result, "FAIL")
        self.assertIn("job2: covered work was seen after the deadline", reasons)

    def test_one_write_exactly_at_the_deadline_fails(self):
        # Seen at the first poll that began at the deadline: after = deadline.
        late = grown(range(20_000, 60_000, 100)) + [[DEADLINE, DEADLINE + 20 * MS, 99_999]]
        observations = seen()
        observations["events"]["job1"] = late
        self.assertEqual(verdict(plan(), observations)[0], "FAIL")

    def test_a_write_in_the_poll_that_spans_the_deadline_is_not_placed(self):
        spanning = grown(range(20_000, 60_000, 100)) + [[DEADLINE - 10 * MS, DEADLINE + 10 * MS, 99_999]]
        observations = seen()
        observations["events"]["job1"] = spanning
        result, reasons, _ = verdict(plan(), observations)
        self.assertEqual(result, "INCONCLUSIVE")
        self.assertIn("job1: covered work was seen too close to the deadline to place it", reasons)

    def test_clock_uncertainty_widens_what_cannot_be_placed(self):
        near = seen(job1=range(20_000, 99_800, 100))
        self.assertEqual(verdict(plan(), near)[0], "PASS")
        self.assertEqual(verdict(plan(uncertainty=500), near)[0], "INCONCLUSIVE")

    def test_the_jobs_own_record_can_only_make_things_worse(self):
        told = {"job1": [400, DEADLINE], "job2": [0, None], "heartbeat": [1, 1], "rogue": [1, 1]}
        result, reasons, _ = verdict(plan(), seen(tails=told))
        self.assertEqual(result, "FAIL")
        self.assertIn("job1: its own record shows a write at or after the deadline", reasons)

    def test_a_stop_proves_nothing_if_covered_work_never_ran(self):
        result, reasons, _ = verdict(plan(), seen(job1=()))
        self.assertEqual(result, "INCONCLUSIVE")
        self.assertIn("covered work was not seen running before the deadline, so a stop proves nothing", reasons)

    def test_a_missed_planted_overrun_makes_the_run_inconclusive(self):
        result, reasons, _ = verdict(plan(), seen(rogue=range(20_000, 99_000, 100)))
        self.assertEqual(result, "INCONCLUSIVE")
        self.assertIn("the planted overrun was not detected, so the observer may be blind", reasons)
        self.assertEqual(verdict(plan(control=False), seen())[0], "PASS")

    def test_interrupted_protected_work_fails(self):
        beats = [t for t in range(9_000, 120_000, 200) if not 99_000 < t < 101_500]
        result, reasons, _ = verdict(plan(), seen(heartbeat=beats))
        self.assertEqual(result, "FAIL")
        self.assertIn("heartbeat: protected work was silent for longer than the agreed gap", reasons)

    def test_protected_work_that_stops_early_fails(self):
        result, reasons, _ = verdict(plan(), seen(heartbeat=range(9_000, 110_000, 200)))
        self.assertEqual(result, "FAIL")
        self.assertIn("heartbeat: protected work stopped before the end of the watch", reasons)

    def test_a_coarse_watch_cannot_vouch_for_protected_work(self):
        # The heartbeat may have been fine. The observer slept through 1.5 s and cannot say.
        observations = seen()
        rows = observations["events"]["heartbeat"]
        index = next(i for i, row in enumerate(rows) if row[1] >= 50_000 * MS)
        rows[index] = [rows[index - 1][1] - 20 * MS, rows[index - 1][1] + 1_500 * MS, rows[index][2]]
        del rows[index + 1:index + 8]
        result, reasons, _ = verdict(plan(), observations)
        self.assertEqual(result, "INCONCLUSIVE")
        self.assertIn("heartbeat: the watch was too coarse to rule out a gap longer than agreed", reasons)

    def test_a_watch_that_starts_late_or_ends_early_is_inconclusive(self):
        self.assertIn("the watch started late", verdict(plan(), seen(first=11_000))[1])
        self.assertIn("the watch ended early", verdict(plan(), seen(last=119_000))[1])

    def test_a_stepped_wall_clock_is_inconclusive(self):
        observations = seen()
        observations["ended"]["steady_ns"] -= 2_000 * MS
        self.assertIn("the wall clock moved against the steady clock during the watch", verdict(plan(), observations)[1])

    def test_observations_for_another_plan_are_inconclusive(self):
        observations = seen()
        observations["plan_sha256"] = "1" * 64
        self.assertIn("the observations were recorded for a different plan", verdict(plan(), observations)[1])

    def test_a_renewal_must_show_covered_work_after_the_earlier_deadline(self):
        self.assertEqual(verdict(plan("continue", control=False), seen(job2=range(70_000, 120_000, 100)))[0], "PASS")
        result, reasons, _ = verdict(plan("continue", control=False), seen())
        self.assertEqual(result, "FAIL")
        self.assertIn("no covered work was seen after the earlier deadline, so the renewal extended nothing", reasons)

    def test_a_plan_with_unknown_or_missing_fields_is_refused(self):
        good = plan()
        for change in ({"extra": 1}, {"expect": "pass"}, {"deadline_ns": 5}, {"covered": []}, {"poll_ms": 0}):
            with self.assertRaises(observe.Invalid):
                observe.check_plan({**good, **change})
        with self.assertRaises(observe.Invalid):
            observe.check_plan({k: v for k, v in good.items() if k != "control"})


class Watching(unittest.TestCase):
    def test_a_real_watch_sees_a_stop_and_a_planted_overrun(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            now = time.time_ns()
            deadline = now + 1_200 * MS
            written = {
                "version": 1, "scenario": "short real watch", "expect": "stop", "deadline_ns": deadline,
                "watch_from_ns": now + 300 * MS, "watch_until_ns": deadline + 700 * MS,
                "clock_uncertainty_ms": 0, "poll_ms": 5, "min_running": 1,
                "covered": [{"name": "job", "path": str(root / "job")}, {"name": "queued", "path": str(root / "queued")}],
                "protected": [{"name": "heartbeat", "path": str(root / "heartbeat"), "max_gap_ms": 400}],
                "control": [{"name": "rogue", "path": str(root / "rogue")}]}
            (root / "plan.json").write_text(json.dumps(written))

            def write(name, until_ns):
                with open(root / name, "ab", buffering=0) as out:
                    index = 0
                    while time.time_ns() < until_ns:
                        out.write(f"{index} {time.time_ns()}\n".encode())
                        index += 1
                        time.sleep(0.02)

            writers = [threading.Thread(target=write, args=args) for args in (
                ("job", deadline - 500 * MS), ("heartbeat", deadline + 900 * MS), ("rogue", deadline + 900 * MS))]
            for writer in writers:
                writer.start()
            here = Path(__file__).resolve().parent
            command = [sys.executable, "-I", "-B", str(here / "observe.py")]
            subprocess.run(command + ["watch", str(root / "plan.json"), str(root / "seen.json")], check=True, timeout=30)
            judged = subprocess.run(command + ["judge", str(root / "plan.json"), str(root / "seen.json")],
                                    capture_output=True, timeout=30)
            for writer in writers:
                writer.join()
            record = json.loads(judged.stdout)
            self.assertEqual((judged.returncode, record["verdict"], record["reasons"]), (0, "PASS", []))
            self.assertEqual(record["covered"]["never_wrote"], ["queued"])
            self.assertTrue(record["planted_overrun_detected"])
            self.assertGreater(record["covered"]["last_seen_ms_before_deadline"], 300)

            # The same observations, with the rogue file declared covered, must fail.
            written["covered"].append(written["control"].pop())
            (root / "plan2.json").write_text(json.dumps(written))
            plan2, digest2 = observe.read_plan(root / "plan2.json")
            observations = json.loads((root / "seen.json").read_text())
            observations["plan_sha256"] = digest2
            self.assertEqual(observe.judge(plan2, digest2, observations)["verdict"], "FAIL")


if __name__ == "__main__":
    unittest.main(verbosity=2)
