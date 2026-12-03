"""
Pure training math used by the API and mirrored 1:1 by the app's offline demo engine
(app/src/demo/core.ts). Everything here works on plain values, never on ORM objects,
so the same functions can be checked against golden fixtures from both languages.

Rounding: Python's round() is banker's rounding, JavaScript's Math.round() rounds half
up. To keep the two implementations byte-identical we never call round() directly and
use the half-up helpers below instead.
"""
from __future__ import annotations

import math
from collections.abc import Iterable, Mapping


def round_half_up(x: float, digits: int = 0) -> float:
    """Round half away from zero for positives (matches JS Math.round for x >= 0)."""
    m = 10 ** digits
    return math.floor(x * m + 0.5) / m


def r0(x: float) -> int:
    return int(round_half_up(x, 0))


def r1(x: float) -> float:
    return round_half_up(x, 1)


def epley_1rm(weight: float, reps: int) -> float:
    """Estimated one-rep max (Epley). A single rep is the max itself."""
    if reps <= 0 or weight <= 0:
        return 0.0
    if reps == 1:
        return float(weight)
    return weight * (1 + reps / 30)


def set_volume(sets: Iterable[Mapping]) -> float:
    """Training volume = Σ weight × reps over completed sets."""
    return sum(float(s['weight'] or 0) * int(s['reps'] or 0) for s in sets if s.get('done'))


# MET values (Compendium of Physical Activities, rounded) per session kind.
MET = {
    'strength': 5.0,
    'hiit': 8.0,
    'mobility': 2.8,
    'cycling': 7.0,
}


def running_met(speed_kmh: float) -> float:
    """Running MET grows roughly linearly with speed (≈ 1 MET per km/h above 1.4)."""
    return max(6.0, speed_kmh - 1.4) if speed_kmh > 0 else 6.0


def session_kcal(kind: str, duration_s: int, body_kg: float, distance_m: int | None = None) -> int:
    """Energy estimate: kcal = MET × body mass (kg) × hours."""
    hours = max(duration_s, 0) / 3600
    if kind == 'run':
        speed = (distance_m or 0) / 1000 / hours if hours > 0 else 0
        met = running_met(speed)
    else:
        met = MET.get(kind, 4.0)
    return r0(met * body_kg * hours)


def pace_label(seconds: float) -> str:
    """Seconds → 'm:ss' (also used for 5 km times, e.g. 24:12)."""
    s = r0(seconds)
    return f'{s // 60}:{s % 60:02d}'


def five_k_time(distance_m: int, duration_s: int) -> float | None:
    """Projected 5 km time from a run of at least 5 km (even pace assumed)."""
    if not distance_m or distance_m < 5000 or not duration_s:
        return None
    return duration_s * 5000 / distance_m


def pct_change(current: float, previous: float) -> int | None:
    if not previous:
        return None
    return r0((current - previous) / previous * 100) if current >= previous else -r0((previous - current) / previous * 100)

