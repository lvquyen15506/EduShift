"""Pure matching rules shared by recommendations, candidates, and applications."""

from datetime import UTC, datetime, timedelta
from math import asin, cos, radians, sin, sqrt


def distance_km(lat1, lon1, lat2, lon2):
    a1, a2 = radians(lat1), radians(lat2)
    delta_a, delta_b = a2 - a1, radians(lon2 - lon1)
    arc = sin(delta_a / 2) ** 2 + cos(a1) * cos(a2) * sin(delta_b / 2) ** 2
    return 12742 * asin(sqrt(min(1, arc)))


# A student "declared" their time when they said anything within this long of a shift.
DECLARED_WINDOW = timedelta(days=7)


def schedule_window(shifts) -> tuple[datetime, datetime]:
    """The span of schedule rows that matching can look at for these shifts.

    Rows outside it change neither availability (overlap with the shift) nor
    `schedule_declared` (within DECLARED_WINDOW of the start), so callers may load only this span.
    """
    starts = [utc_naive(shift.start_time) for shift in shifts]
    ends = [utc_naive(shift.end_time) for shift in shifts]
    return min(starts) - DECLARED_WINDOW, max(max(ends), max(starts) + DECLARED_WINDOW)


def utc_naive(value: datetime) -> datetime:
    if value.tzinfo is not None:
        return value.astimezone(UTC).replace(tzinfo=None)
    return value


def schedule_available(start: datetime, end: datetime, schedules) -> bool:
    start, end = utc_naive(start), utc_naive(end)
    entries = list(schedules)
    if any(
        item.type in {'STUDY', 'BUSY', 'WORK'} and item.start_time < end and item.end_time > start
        for item in entries
    ):
        return False
    # Availability is the default. FREE rows are informational only; students
    # should not have to pre-fill every free interval before receiving a shift.
    # Only declared study, busy, or already accepted work intervals can block it.
    return True


def schedule_declared(start: datetime, schedules) -> bool:
    """Did the student say anything about their own time within a week of this shift?

    WORK rows do not count: EduShift adds them itself when a shift is accepted.
    """
    start = utc_naive(start)
    week = DECLARED_WINDOW
    return any(
        item.type in {'STUDY', 'BUSY', 'FREE'}
        and item.start_time < start + week
        and item.end_time > start - week
        for item in schedules
    )


def match_student_shift(student, shift):
    if not schedule_available(shift.start_time, shift.end_time, student.schedules):
        return {'score': 0, 'reasons': ['Không phù hợp thời gian'], 'available': False}

    required = {part.strip().casefold() for part in (shift.required_skills or '').split(',') if part.strip()}
    skills = {part.strip().casefold() for part in (student.skills or '').split(',') if part.strip()}
    skill_fraction = len(required & skills) / len(required) if required else 1
    rating = student.average_rating
    has_location = all(
        getattr(value, name, None) is not None
        for value, name in (
            (student, 'latitude'),
            (student, 'longitude'),
            (shift, 'latitude'),
            (shift, 'longitude'),
        )
    )
    # Nothing to compare with is not proof of a fit: such a student can still be picked, but ranks lower.
    declared = schedule_declared(shift.start_time, student.schedules)
    score = (60 if declared else 30) + 25 * skill_fraction
    reasons = ['Phù hợp thời gian' if declared else 'Chưa khai báo lịch quanh ngày này']
    if required:
        reasons.append(f'Đáp ứng {len(required & skills)}/{len(required)} kỹ năng')
    if rating is not None:
        score += 15 * max(0, min(5, float(rating))) / 5
        reasons.append(f'Đánh giá thật {rating:g}/5')
    else:
        reasons.append('Chưa có đánh giá')
    if has_location:
        km = distance_km(student.latitude, student.longitude, shift.latitude, shift.longitude)
        distance_points, band = (
            (10, 'dưới 5 km')
            if km < 5
            else (7, '5–15 km')
            if km < 15
            else (3, '15–30 km')
            if km < 30
            else (0, 'trên 30 km')
        )
        score = score * 0.9 + distance_points
        reasons.append('Khoảng cách ước tính: ' + band)
    return {'score': int(score + 0.5), 'reasons': reasons, 'available': True}
