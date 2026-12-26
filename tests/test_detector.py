import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path

from rotorlens.__main__ import scan
from rotorlens.detector import (
    CHANNELS,
    MEMORY,
    WARMUP,
    WINDOW,
    Integrity,
    Monitor,
    Reading,
)
from rotorlens.records import analyze

ZERO = datetime(2020, 1, 1)
ROOT = Path(__file__).resolve().parents[1]


def reading(i, flow=10.0, jitter=0.0):
    return Reading(
        ZERO + timedelta(seconds=i), (0.02, 0.03, 1.0 + jitter, 1.0, 70.0, 22.0, 230.0, flow)
    )


def ready(**options):
    detector = Monitor(**options)
    for i in range(WARMUP):
        v = detector.push(reading(i, jitter=i / 10000))
        assert not v.alarm and not v.evidence
    return detector


class MonitorTests(unittest.TestCase):
    def test_constant_columns_have_nonzero_scales(self):
        self.assertTrue(all(s > 0 for s in ready().scale))

    def test_latch_and_hysteresis(self):
        d = ready(smooth=False, adapt=False)
        out = [
            d.push(reading(WARMUP + i, x)).alarm
            for i, x in enumerate([20] * 4 + [11.1] * 2 + [10] * 6)
        ]
        self.assertEqual(out, [False] * 3 + [True] * 8 + [False])

    def test_ewma_uses_elapsed_time(self):
        d = ready(adapt=False)
        e = d.push(reading(WARMUP + 3, 10.55))
        self.assertAlmostEqual(e.evidence[-1], 0.5)

    def test_gap_resets_confirmation(self):
        d = ready(smooth=False)
        for i in range(4):
            v = d.push(reading(WARMUP + i, 20.0))
        self.assertTrue(v.alarm)
        e = d.push(reading(WARMUP + 11, 20.0))
        self.assertEqual((e.quality, e.gap_seconds, e.alarm), ("gap", 8, False))

    def test_invalid_time(self):
        d = ready()
        with self.assertRaises(ValueError):
            d.push(reading(WARMUP - 1))

    def test_invalid_sensor(self):
        d = ready()
        for v in (float("nan"), float("-inf"), 1e15):
            with self.assertRaises(ValueError):
                d.push(reading(WARMUP, v))
        with self.assertRaises(ValueError):
            d.push(Reading(ZERO, (1.0,)))

    def test_impulse_does_not_trigger_latch_in_raw_mode(self):
        d = ready(smooth=False, adapt=False)
        self.assertFalse(d.push(reading(WARMUP, 120.0)).alarm)
        self.assertFalse(d.push(reading(WARMUP + 1)).alarm)

    def test_quality_memory_is_bounded(self):
        d = Integrity()
        for i in range(2000):
            self.assertEqual(d.push((i,) * 8, 1), "")
        self.assertLessEqual(len(d.counts), MEMORY)
        self.assertEqual(len(d.history), MEMORY)
        for i in range(WINDOW):
            self.assertEqual(d.push((i,) * 8, 1), "")

    def test_gap_breaks_a_repeated_block(self):
        d = Integrity()
        for i in list(range(10)) + [0, 1, 2, 3, 4]:
            d.push((i,) * 8, 1)
        self.assertEqual(d.push((5,) * 8, 10), "gap")
        self.assertEqual(d.push((6,) * 8, 1), "")

    def test_labels_and_future_cannot_change_past(self):
        f = ROOT / "data/valve1/12.csv"
        rows = f.read_text().splitlines()
        full = analyze(f)
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "prefix.csv"
            path.write_text("\n".join(";".join(row.split(";")[:9]) for row in rows[:701]))
            prefix = analyze(path)
            self.assertIsNone(prefix.labels)
            self.assertEqual(full.events[:700], prefix.events)

    def test_cli_wont_overwrite_input(self):
        with tempfile.TemporaryDirectory() as temp:
            f = Path(temp) / "input.csv"
            f.write_text("test")
            with self.assertRaises(FileExistsError):
                scan(f, f, "adaptive")
            self.assertEqual(f.read_text(), "test")

    def test_malformed_csv_no_partial_output(self):
        with tempfile.TemporaryDirectory() as temp:
            f, dest = Path(temp) / "bad.csv", Path(temp) / "out.jsonl"
            f.write_text(
                ";".join(("datetime", *CHANNELS))
                + "\n2020-01-01 00:00:00;"
                + ";".join(["0"] * 8)
                + "\nbad"
            )
            with self.assertRaises(ValueError):
                scan(f, dest, "adaptive")
            self.assertFalse(dest.exists())

    def test_header_validation(self):
        with tempfile.TemporaryDirectory() as temp:
            f = Path(temp) / "bad.csv"
            f.write_text("datetime;datetime;Speed\n")
            with self.assertRaises(ValueError):
                analyze(f)
