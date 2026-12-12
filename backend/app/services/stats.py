"""Week-by-week numbers for the admin and employer dashboard charts.

Weeks run Monday to Sunday on the Vietnam calendar, the current week last. Everything is counted in
Python over the rows of the window: the platform is small, and this keeps the week rule in one place.
"""

import uuid
from datetime import date, datetime, timedelta

from sqlalchemy.orm import Session

from .. import models
from .shifts import VN_UTC_OFFSET, vn_day_start_utc

# Ever taken by the student, whatever happened afterwards.
ACCEPTED_ONCE = {'ACCEPTED', 'LEAVE_REQUESTED', 'COMPLETED'}


def week_starts(weeks: int, now: datetime | None = None) -> list[date]:
    """Mondays of the last `weeks` Vietnam weeks, oldest first."""
    today = ((now or datetime.utcnow()) + VN_UTC_OFFSET).date()
    monday = today - timedelta(days=today.weekday())
    return [monday - timedelta(weeks=weeks - 1 - index) for index in range(weeks)]


def week_of(moment: datetime) -> date:
    day = (moment + VN_UTC_OFFSET).date()
    return day - timedelta(days=day.weekday())


def _funnel(statuses) -> dict:
    rows = [status for status in statuses if status != 'WITHDRAWN']
    return {
        'applied': len(rows),
        'accepted': sum(status in ACCEPTED_ONCE for status in rows),
        'completed': sum(status == 'COMPLETED' for status in rows),
    }


def admin_weekly(db: Session, weeks: int, include_simulated: bool) -> dict:
    starts = week_starts(weeks)
    since = vn_day_start_utc(starts[0])
    simulated = {
        employer_id
        for (employer_id,) in db.query(models.Employer.user_id).filter(models.Employer.is_simulated.is_(True))
    }
    keep = (
        (lambda employer_id: True)
        if include_simulated
        else (lambda employer_id: employer_id not in simulated)
    )
    buckets = {
        start: {'start': start.isoformat(), 'students': 0, 'employers': 0, 'shifts': 0} for start in starts
    }

    users = db.query(models.User.id, models.User.role, models.User.created_at).filter(
        models.User.created_at >= since, models.User.deleted_at.is_(None)
    )
    for user_id, role, created_at in users:
        bucket = buckets.get(week_of(created_at))
        if bucket is None:
            continue
        if role == 'STUDENT':
            bucket['students'] += 1
        elif role == 'EMPLOYER' and keep(user_id):
            bucket['employers'] += 1
    shifts = db.query(models.JobShift.employer_id, models.JobShift.created_at).filter(
        models.JobShift.created_at >= since
    )
    for employer_id, created_at in shifts:
        bucket = buckets.get(week_of(created_at))
        if bucket is not None and keep(employer_id):
            bucket['shifts'] += 1

    applications = (
        db.query(models.Application.status, models.JobShift.employer_id)
        .join(models.JobShift, models.JobShift.id == models.Application.shift_id)
        .filter(models.Application.applied_at >= since)
    )
    rows = [status for status, employer_id in applications if keep(employer_id)]
    return {
        'weeks': list(buckets.values()),
        'funnel': _funnel(rows),
        'include_simulated': include_simulated,
        'simulated_employers': len(simulated),
    }


def employer_weekly(db: Session, employer_id: uuid.UUID, weeks: int) -> dict:
    """Seats asked for and seats taken per week (by shift start), and the employer's hiring funnel."""
    starts = week_starts(weeks)
    since = vn_day_start_utc(starts[0])
    until = vn_day_start_utc(starts[-1] + timedelta(days=7))
    buckets = {start: {'start': start.isoformat(), 'seats': 0, 'filled': 0} for start in starts}
    shifts = (
        db.query(models.JobShift)
        .filter(
            models.JobShift.employer_id == employer_id,
            models.JobShift.start_time >= since,
            models.JobShift.start_time < until,
        )
        .all()
    )
    applications = []
    for shift in shifts:
        bucket = buckets.get(week_of(shift.start_time))
        taken = sum(app.status in ACCEPTED_ONCE for app in shift.applications)
        applications.extend(app.status for app in shift.applications)
        if bucket is not None:
            bucket['seats'] += shift.required_workers or 0
            bucket['filled'] += min(taken, shift.required_workers or 0)
    return {'weeks': list(buckets.values()), 'funnel': _funnel(applications)}
