"""Command-line entrypoint. No privileged operations or network access."""

import argparse
import csv
import json
from pathlib import Path

from .build import build
from .detector import CHANNELS, WARMUP, Monitor
from .evaluate import METHODS
from .records import records


def scan(path, dest, method):
    model = Monitor(**METHODS[method])
    count = 0
    # Exclusive creation protects the input and existing reports.
    with dest.open("x", encoding="utf-8") as out:
        try:
            for sample, _ in records(path):
                v = model.push(sample)
                dominant = (
                    max(range(len(CHANNELS)), key=lambda i: abs(v.evidence[i]))
                    if v.evidence
                    else None
                )
                line = dict(
                    time=str(sample.time),
                    method=method,
                    warmup=not v.evidence,
                    alarm=v.alarm,
                    score=v.score,
                    quality=v.quality or None,
                    gap_s=v.gap_seconds,
                    leading=CHANNELS[dominant] if dominant is not None else None,
                    evidence=dict(zip(CHANNELS, v.evidence)),
                )
                out.write(json.dumps(line, allow_nan=False) + "\n")
                count += 1
            if count <= WARMUP:
                raise ValueError(f"More than {WARMUP} samples required")
        except Exception:
            out.close()
            dest.unlink(missing_ok=True)
            raise
    print(f"{count} readings -> {dest}")


def main():
    parser = argparse.ArgumentParser(prog="python -m rotorlens")
    sub = parser.add_subparsers(dest="action", required=True)
    cli = sub.add_parser("scan", help="scan a semicolon-separated SKAB recording")
    cli.add_argument("input", type=Path)
    cli.add_argument("-o", "--output", type=Path, required=True)
    cli.add_argument("--method", choices=METHODS, default="adaptive")
    site = sub.add_parser("build", help="reproduce the evaluation, reports and offline viewer")
    site.add_argument("-o", "--output", type=Path, default=Path("RotorLens.html"))
    args = parser.parse_args()
    try:
        if args.action == "scan":
            scan(args.input, args.output, args.method)
        else:
            if args.output.suffix.lower() != ".html":
                parser.error("Choose an .html destination")
            build(args.output)
    except (ValueError, OSError, csv.Error) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
