"""Reproducible, per-sample scoring plus stricter incident-onset evaluation."""

from pathlib import Path
from statistics import median

from .detector import LIMIT, WARMUP
from .records import analyze

DEV = {f"valve1/{i}" for i in range(6)} | {f"other/{i}" for i in range(5, 10)}
METHODS = {"raw": {"smooth": False, "adapt": False}, "fixed": {"adapt": False}, "adaptive": {}}


def starts(series):
    return [i for i, value in enumerate(series) if value and (i == 0 or not series[i - 1])]


def measure(run):
    y = run.labels
    if y is None:
        raise ValueError("Binary labels required")
    alarms = [v.alarm for v in run.events]
    pairs = list(zip(y[WARMUP:], alarms[WARMUP:]))
    tp, fp, tn, fn = [pairs.count(pair) for pair in [(1, True), (0, True), (0, False), (1, False)]]
    edges = starts(alarms)
    delays = []
    for begin in starts(y):
        end = next((i for i in range(begin, len(y)) if not y[i]), len(y))
        first = next((i for i in edges if begin <= i < end), None)
        delays.append(
            int((run.readings[first].time - run.readings[begin].time).total_seconds())
            if first is not None
            else None
        )
    return dict(
        tp=tp,
        fp=fp,
        tn=tn,
        fn=fn,
        delays=delays,
        false_starts=sum(1 for i in edges if not y[i]),
        quality=sum(bool(v.quality) for v in run.events),
    )


def combine(rows):
    out = {k: sum(r[k] for r in rows) for k in ("tp", "fp", "tn", "fn", "false_starts", "quality")}
    tp, fp, tn, fn = [out[k] for k in ("tp", "fp", "tn", "fn")]
    delays = [d for row in rows for d in row["delays"]]
    hits = [d for d in delays if d is not None]
    out.update(
        points=tp + fp + tn + fn,
        events=len(delays),
        detected=len(hits),
        within_60s=sum(d <= 60 for d in hits),
        median_delay=median(hits) if hits else None,
        precision=tp / max(1, tp + fp),
        recall=tp / max(1, tp + fn),
        f1=2 * tp / max(1, 2 * tp + fp + fn),
        fpr=fp / max(1, fp + tn),
    )
    return out


def evaluate(root: Path):
    runs = {}
    report = {"warmup": WARMUP, "limit": LIMIT, "files": {}, "groups": {}}
    paths = sorted(
        root.glob("*/*.csv"), key=lambda f: (f.parent.name, int(f.stem) if f.stem.isdigit() else -1)
    )
    by_split = {"dev": set(), "test": set()}
    for path in paths:
        name = path.relative_to(root).with_suffix("").as_posix()
        if path.parent.name == "anomaly-free":
            name = "normal"
        group = "control" if name == "normal" else "dev" if name in DEV else "test"
        entry = {"group": group}
        for method, options in METHODS.items():
            run = analyze(path, **options)
            if group == "control":
                run.labels = [0] * len(run.readings)
            if run.labels is None:
                raise ValueError(f"{name} needs anomaly labels for benchmarking")
            if any(run.labels[:WARMUP]):
                raise ValueError(f"{name} has a contaminated warmup")
            entry[method] = measure(run)
            if method == "adaptive":
                runs[name] = run
                by_split["dev" if group == "control" else group].update(
                    r.time for r in run.readings
                )
        report["files"][name] = entry
    if by_split["dev"] & by_split["test"]:
        raise ValueError("Overlapping dev/test timestamps")
    for group in ("test", "dev", "all", "control"):
        files = [
            v
            for v in report["files"].values()
            if v["group"] == group or (group == "all" and v["group"] != "control")
        ]
        report["groups"][group] = {m: combine([r[m] for r in files]) for m in METHODS}
    return report, runs
