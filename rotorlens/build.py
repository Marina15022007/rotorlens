"""Package the viewer for offline use. Only trusted, pinned SKAB inputs are embedded."""

import csv
import gzip
import json
from base64 import b64encode
from pathlib import Path

from .detector import (
    CHANNELS,
    CLEAR_RATIO,
    FLOORS,
    HALF_LIFE,
    LIMIT,
    MAX_GAP,
    MEMORY,
    OFF,
    ON,
    REFERENCE_HALF_LIFE,
    RELATIVE,
    WARMUP,
    WINDOW,
)
from .evaluate import METHODS, evaluate, starts
from .quality import fixtures
from .records import analyze

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


def packed(run):
    times = [int((v.time - run.readings[0].time).total_seconds()) for v in run.readings]
    return dict(
        start=str(run.readings[0].time),
        t=times,
        x=[s.values for s in run.readings],
        y=run.labels,
        center=run.center,
        scale=run.scale,
        q={i: v.quality for i, v in enumerate(run.events) if v.quality},
        methods={},
    )


def prepare(report, runs):
    data = {}
    for key, run in runs.items():
        record = packed(run)
        for method, options in METHODS.items():
            f = "anomaly-free/anomaly-free" if key == "normal" else key
            model = (
                run if method == "adaptive" else analyze(ROOT / "data" / (f + ".csv"), **options)
            )
            flags = [int(v.alarm) for v in model.events]
            record["methods"][method] = dict(
                alarms=flags,
                edges=starts(flags),
                evidence=[[round(v, 5) for v in e.evidence] for e in model.events],
            )
        data[key] = record
    checks = list(fixtures(runs["normal"].readings))
    return dict(
        report=report,
        runs=data,
        checks=checks,
        channels=CHANNELS,
        params=dict(
            limit=LIMIT,
            warmup=WARMUP,
            on=ON,
            off=OFF,
            clear=CLEAR_RATIO,
            gap=MAX_GAP,
            memory=MEMORY,
            window=WINDOW,
            half=HALF_LIFE,
            slow=REFERENCE_HALF_LIFE,
            floors=FLOORS,
            relative=RELATIVE,
        ),
    )


def encode(raw):
    return b64encode(raw).decode("ascii")


def build(dest: Path):
    report, runs = evaluate(ROOT / "data")
    payload = prepare(report, runs)
    reports = ROOT / "reports"
    reports.mkdir(exist_ok=True)
    (reports / "metrics.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    checks = [{k: v for k, v in c.items() if k != "frames"} for c in payload["checks"]]
    (reports / "quality.json").write_text(
        json.dumps(checks, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    if not all(c["passed"] for c in checks):
        raise ValueError("Quality regression")
    with (reports / "runs.csv").open("w", newline="", encoding="utf-8") as out:
        wr = csv.writer(out)
        wr.writerow(
            [
                "name",
                "group",
                "method",
                "TP",
                "FP",
                "TN",
                "FN",
                "delay_s",
                "false_starts",
                "quality",
            ]
        )
        for k, v in report["files"].items():
            for method in METHODS:
                m = v[method]
                wr.writerow(
                    [
                        k,
                        v["group"],
                        method,
                        m["tp"],
                        m["fp"],
                        m["tn"],
                        m["fn"],
                        next(iter(m["delays"]), None),
                        m["false_starts"],
                        m["quality"],
                    ]
                )

    def read(name):
        return (WEB / name).read_text(encoding="utf-8")

    view = read("index.html")
    raw = json.dumps(payload, separators=(",", ":"), allow_nan=False).encode()
    fallback = WEB / "pump.png"
    assets = {
        "STYLE": read("style.css"),
        "FONT": encode((WEB / "vendor/Manrope.ttf").read_bytes()),
        "BACKUP": encode(fallback.read_bytes()) if fallback.exists() else "",
        "MODEL": read("pump.js"),
        "APP": read("app.js"),
        "THREE": read("vendor/three.min.js"),
        "IMPORTER": read("csv.js"),
        "DATA": encode(gzip.compress(raw, 6, mtime=0)),
        "NOTICE": read("notice.txt")
        + "\n"
        + read("vendor/LICENSE.three")
        + "\n"
        + read("vendor/OFL.txt")
        + "\n"
        + (ROOT / "data/LICENSE").read_text(encoding="utf-8"),
    }
    for tag, value in assets.items():
        view = view.replace("{{" + tag + "}}", value)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(view, encoding="utf-8", newline="\n")
    print(dest, report["groups"]["test"]["adaptive"])
