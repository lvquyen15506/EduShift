"""Loading only the schedule rows inside schedule_window must not change any match result."""

import random
from datetime import datetime, timedelta
from types import SimpleNamespace

from app.matching import match_student_shift, schedule_window


def _row(start, hours, kind):
    return SimpleNamespace(start_time=start, end_time=start + timedelta(hours=hours), type=kind)


def test_rows_outside_the_window_never_change_the_match():
    rng = random.Random(7)
    base = datetime(2026, 10, 1)
    for _ in range(300):
        start = base + timedelta(days=rng.randint(0, 60), hours=rng.randint(0, 23))
        shift = SimpleNamespace(
            start_time=start,
            end_time=start + timedelta(hours=rng.choice([2, 4, 9])),
            required_skills='Phục vụ',
            latitude=None,
            longitude=None,
        )
        rows = [
            _row(
                base + timedelta(hours=rng.randint(0, 24 * 75)),
                rng.choice([2, 3]),
                rng.choice(['STUDY', 'BUSY', 'FREE', 'WORK']),
            )
            for _ in range(rng.randint(0, 40))
        ]
        lo, hi = schedule_window([shift])
        inside = [row for row in rows if row.start_time < hi and row.end_time > lo]
        student = SimpleNamespace(skills='Phục vụ', average_rating=None, latitude=None, longitude=None)
        full = match_student_shift(SimpleNamespace(**vars(student), schedules=rows), shift)
        windowed = match_student_shift(SimpleNamespace(**vars(student), schedules=inside), shift)
        assert full == windowed
