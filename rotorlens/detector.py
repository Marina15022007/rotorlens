"""Causal detector. No labels, filenames or scenario identifiers enter this module."""

import math
from collections import Counter, deque
from dataclasses import dataclass
from datetime import datetime
from statistics import mean, stdev

CHANNELS = (
    "Accelerometer1RMS",
    "Accelerometer2RMS",
    "Current",
    "Pressure",
    "Temperature",
    "Thermocouple",
    "Voltage",
    "Volume Flow RateRMS",
)
# Lower bounds on scale in the original sensor units. These are engineering
# assumptions for this lab, NOT certified instrument tolerances.
FLOORS = (0.00055, 0.00085, 0.2, 0.16, 2.0, 0.25, 6.0, 0.55)
RELATIVE = (0.04, 0.04, 0.0, 0.0, 0.03, 0.02, 0.0, 0.012)
WARMUP = 90
MAX_GAP = 5
WINDOW = 6
MEMORY = 512
HALF_LIFE = 4.0
REFERENCE_HALF_LIFE = 240.0
LIMIT = 2.4
ON = 4
OFF = 6
CLEAR_RATIO = 0.75


@dataclass(frozen=True)
class Reading:
    time: datetime
    values: tuple[float, ...]


@dataclass(frozen=True)
class Verdict:
    evidence: tuple[float, ...]
    alarm: bool
    quality: str = ""
    gap_seconds: int = 0

    @property
    def score(self):
        return max(map(abs, self.evidence), default=0.0)


class Integrity:
    """Quality hints, independent of the process score. Bounded exact matching."""

    def __init__(self):
        self.tail = deque(maxlen=WINDOW)
        self.history = deque()
        self.counts = Counter()

    def push(self, row, gap):
        if gap > MAX_GAP:
            self.tail.clear()
        self.tail.append(row)
        if gap > MAX_GAP:
            return "gap"
        if len(self.tail) < WINDOW:
            return ""
        key = tuple(self.tail)
        seen = self.counts[key] > 0
        self.history.append(key)
        self.counts[key] += 1
        if len(self.history) > MEMORY:
            old = self.history.popleft()
            self.counts[old] -= 1
            if self.counts[old] == 0:
                del self.counts[old]
        if len(set(key)) == 1:
            return "frozen"
        return "repeat" if seen else ""


class Monitor:
    """Initial normal block -> standardized innovations -> time-aware EWMA -> latch."""

    def __init__(self, *, smooth=True, adapt=True, limit=LIMIT):
        if not math.isfinite(limit) or limit <= 0:
            raise ValueError("limit must be positive and finite")
        self.smooth = smooth
        self.adapt = adapt
        self.offset = (0.0,) * len(CHANNELS)
        self.limit = limit
        self.previous = None
        self.initial = []
        self.center = self.scale = None
        self.integrity = Integrity()
        self.reset_filter()

    def reset_filter(self):
        self.filtered = (0.0,) * len(CHANNELS)
        self.above = self.below = 0
        self.active = False

    def push(self, reading: Reading) -> Verdict:
        t, x = reading.time, reading.values
        if t.microsecond:
            raise ValueError("whole seconds required")
        if len(x) != len(CHANNELS) or any(not math.isfinite(v) or abs(v) > 1e9 for v in x):
            raise ValueError("invalid sensor vector")
        gap = int((t - self.previous).total_seconds()) if self.previous is not None else 0
        if self.previous is not None and gap <= 0:
            raise ValueError("timestamps must strictly increase in whole seconds")
        self.previous = t
        quality = self.integrity.push(x, gap)

        if self.center is None:
            self.initial.append(x)
            if len(self.initial) == WARMUP:
                cols = list(zip(*self.initial))
                self.center = tuple(mean(col) for col in cols)
                self.scale = tuple(
                    max(stdev(col), floor, abs(c) * rel)
                    for col, floor, c, rel in zip(cols, FLOORS, self.center, RELATIVE)
                )
                self.initial.clear()
            return Verdict((), False, quality, gap)

        if gap > MAX_GAP:
            self.reset_filter()
        z = [(v - c) / s - o for v, c, s, o in zip(x, self.center, self.scale, self.offset)]
        dt = 1 if gap > MAX_GAP else gap
        alpha = 1 - 2 ** (-dt / HALF_LIFE) if self.smooth else 1.0
        self.filtered = tuple(a + alpha * (b - a) for a, b in zip(self.filtered, z))
        score = max(map(abs, self.filtered))
        self.above = self.above + 1 if score >= self.limit else 0
        self.below = self.below + 1 if score < self.limit * CLEAR_RATIO else 0
        if self.above >= ON:
            self.active = True
        if self.below >= OFF:
            self.active = False
        # Freeze the slow reference for a suspected process or integrity event.
        if self.adapt and not quality and not self.active and score < self.limit:
            beta = 1 - 2 ** (-dt / REFERENCE_HALF_LIFE)
            self.offset = tuple(o + beta * max(-3.0, min(3.0, v)) for o, v in zip(self.offset, z))
        return Verdict(self.filtered, self.active, quality, gap)
