"""Injectable clock: "today" and "now" in the user's own time zone (overridden in tests)."""
from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo


class Clock:
    def now(self, tz: str) -> datetime:
        """User-local naive datetime, truncated to seconds."""
        return datetime.now(ZoneInfo(tz)).replace(tzinfo=None, microsecond=0)


class FixedClock(Clock):
    def __init__(self, at: datetime):
        self.at = at

    def now(self, tz: str) -> datetime:
        return self.at


clock: Clock = Clock()


def get_clock() -> Clock:
    return clock


def epoch_s(dt: datetime) -> int:
    """Seconds on the same scale the pure views use (proleptic ordinal days × 86400 + time)."""
    return dt.date().toordinal() * 86400 + dt.hour * 3600 + dt.minute * 60 + dt.second
