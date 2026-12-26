import unittest
from pathlib import Path

from rotorlens.detector import WARMUP, Verdict
from rotorlens.evaluate import evaluate, measure
from rotorlens.quality import fixtures
from rotorlens.records import Run

ROOT = Path(__file__).resolve().parents[1]


class BenchmarkTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report, cls.runs = evaluate(ROOT / "data")

    def test_all_recordings(self):
        self.assertEqual(len(self.runs), 35)
        self.assertEqual(sum(len(r.events) for r in self.runs.values()), 46806)
        self.assertEqual(self.report["groups"]["all"]["adaptive"]["events"], 34)

    def test_check_split(self):
        self.assertEqual(self.report["groups"]["dev"]["adaptive"]["events"], 11)
        test = self.report["groups"]["test"]["adaptive"]
        self.assertEqual((test["points"], test["events"], test["detected"]), (22884, 23, 19))
        self.assertEqual((test["tp"], test["fp"], test["fn"], test["tn"]), (5752, 836, 3056, 13240))
        self.assertEqual((test["median_delay"], test["false_starts"]), (62, 3))

    def test_lab(self):
        checks = list(fixtures(self.runs["normal"].readings))
        self.assertTrue(all(c["passed"] for c in checks))
        self.assertEqual([c["actual"] for c in checks], [185, 185, 180, None])

    def test_open_alarm_does_not_count_as_new_event(self):
        flags = [False] * WARMUP + [True] * 5
        labels = [0] * WARMUP + [0, 1, 1, 0, 1]
        run = Run([], [Verdict((), v) for v in flags], labels, (), ())
        score = measure(run)
        self.assertEqual(score["delays"], [None, None])
        self.assertEqual((score["tp"], score["false_starts"]), (3, 1))

    def test_showcase_delay_is_wall_clock(self):
        run = self.runs["valve1/12"]
        self.assertEqual(run.labels.index(1), 570)
        self.assertEqual(next(i for i, v in enumerate(run.events) if v.alarm), 579)
        self.assertEqual(measure(run)["delays"], [10])

    def test_no_fabricated_quality_warnings_on_control(self):
        self.assertFalse(any(v.quality for v in self.runs["normal"].events))

    def test_real_gap_and_miss(self):
        run = self.runs["other/2"]
        self.assertEqual(max(v.gap_seconds for v in run.events), 247)
        self.assertEqual(measure(run)["delays"], [None])
