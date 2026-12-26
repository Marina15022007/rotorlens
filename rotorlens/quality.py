"""Offline data quality regression cases on a copy of the clean control run."""

from datetime import timedelta

from .detector import WINDOW, Monitor, Reading


def fixtures(samples):
    begin, size = 180, 24
    for kind in ("repeat", "frozen", "gap", "clean"):
        detector = Monitor()
        frames = []
        for i, sample in enumerate(samples[:260]):
            values, stamp = sample.values, sample.time
            if begin <= i < begin + size:
                if kind == "repeat":
                    values = samples[i - 70].values
                if kind == "frozen":
                    values = samples[begin].values
            if i >= begin and kind == "gap":
                stamp += timedelta(seconds=20)
            event = detector.push(Reading(stamp, values))
            frames.append(
                dict(
                    index=i,
                    time=stamp.isoformat(" "),
                    x=values,
                    quality=event.quality,
                    gap=event.gap_seconds,
                    process=event.alarm,
                )
            )
        hits = [v for v in frames if v["quality"]]
        expected = {
            "repeat": begin + WINDOW - 1,
            "frozen": begin + WINDOW - 1,
            "gap": begin,
            "clean": None,
        }[kind]
        actual = hits[0]["index"] if hits else None
        yield dict(
            kind=kind,
            start=begin,
            length=size,
            expected=expected,
            actual=actual,
            passed=expected == actual and all(v["quality"] == kind for v in hits),
            frames=frames[100:230],
        )
