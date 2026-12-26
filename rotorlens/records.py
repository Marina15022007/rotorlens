"""CSV boundary and stream processing for SKAB and unlabelled recordings."""

import csv
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from .detector import CHANNELS, WARMUP, Monitor, Reading


@dataclass
class Run:
    readings: list
    events: list
    labels: list | None
    center: tuple
    scale: tuple


def records(path: Path):
    with path.open(encoding="utf-8-sig", newline="") as src:
        reader = csv.DictReader(src, delimiter=";")
        keys = reader.fieldnames or []
        missing = set(("datetime", *CHANNELS)) - set(keys)
        if missing or len(keys) != len(set(keys)):
            raise ValueError(f"Bad CSV header, missing {sorted(missing)} or duplicate fields")
        for i, row in enumerate(reader, 2):
            try:
                if None in row:
                    raise ValueError("extra fields")
                t = datetime.strptime(row["datetime"], "%Y-%m-%d %H:%M:%S")
                x = tuple(float(row[k]) for k in CHANNELS)
                y = float(row["anomaly"]) if "anomaly" in keys else None
                if y not in (0, 1, None):
                    raise ValueError("expected binary anomaly")
                yield Reading(t, x), None if y is None else int(y)
            except (TypeError, ValueError) as exc:
                raise ValueError(f"{path.name}, record {i}: {exc}") from exc


def analyze(path: Path, **options) -> Run:
    detector = Monitor(**options)
    samples, results, labels = [], [], []
    for sample, label in records(path):
        samples.append(sample)
        results.append(detector.push(sample))
        if label is not None:
            labels.append(label)
    if len(samples) <= WARMUP:
        raise ValueError(f"More than {WARMUP} samples required")
    return Run(samples, results, labels or None, detector.center, detector.scale)
