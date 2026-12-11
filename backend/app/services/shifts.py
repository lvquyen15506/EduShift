from datetime import UTC, date, datetime, time, timedelta

from fastapi import HTTPException
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, contains_eager, selectinload

from .. import models
from ..matching import utc_naive
from .notifications import build_notification

WITHDRAWN = 'WITHDRAWN'
VN_UTC_OFFSET = timedelta(hours=7)  # Vietnam has no daylight saving
# Keeps the day arithmetic below inside what datetime can represent.
MIN_DAY, MAX_DAY = date(1970, 1, 1), date(9000, 1, 1)


def utc_aware(value: datetime | None) -> datetime | None:
    """Stored datetimes are naive UTC; responses must carry an explicit offset."""
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def live_applications(shift: models.JobShift) -> list[models.Application]:
    """Applications that still count: a withdrawn one is as good as absent."""
    return [a for a in shift.applications if a.status != WITHDRAWN]


def shift_dict(shift: models.JobShift):
    data = {
        k: getattr(shift, k)
        for k in [
            'id',
            'title',
            'description',
            'location',
            'latitude',
            'longitude',
            'start_time',
            'end_time',
            'hourly_rate',
            'required_workers',
            'status',
        ]
    }
    for key in ('start_time', 'end_time'):
        data[key] = utc_aware(data[key])
    return {
        **data,
        'employer_id': str(shift.employer_id),
        'company_name': shift.employer.display_name,
        'is_simulated': shift.employer.is_simulated,
        'required_skills': [x for x in (shift.required_skills or '').split(',') if x],
        'applicants': len(live_applications(shift)),
    }


# ---- Student shift search -------------------------------------------------------------


def vn_day_start_utc(day: date) -> datetime:
    """Start of a Vietnam calendar day as naive UTC (how shift times are stored)."""
    return datetime.combine(day, time.min) - VN_UTC_OFFSET


def escape_like(value: str) -> str:
    return value.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')


def student_shift_query(
    db: Session,
    *,
    q: str | None,
    date_from: date | None,
    date_to: date | None,
    min_rate: float | None,
    skill: str | None,
    sort: str,
):
    """Open, not yet started shifts matching the optional filters (no pagination)."""
    query = (
        db.query(models.JobShift)
        .join(models.JobShift.employer)
        .options(contains_eager(models.JobShift.employer), selectinload(models.JobShift.applications))
        .filter(models.JobShift.status == 'OPEN', models.JobShift.start_time > datetime.utcnow())
    )
    if q and q.strip():
        pattern = f'%{escape_like(q.strip())}%'
        query = query.filter(
            or_(
                models.JobShift.title.ilike(pattern, escape='\\'),
                models.JobShift.location.ilike(pattern, escape='\\'),
                models.Employer.company_name.ilike(pattern, escape='\\'),
            )
        )
    if date_from:
        day = min(max(date_from, MIN_DAY), MAX_DAY)
        query = query.filter(models.JobShift.start_time >= vn_day_start_utc(day))
    if date_to:
        next_day = min(max(date_to, MIN_DAY), MAX_DAY) + timedelta(days=1)
        query = query.filter(models.JobShift.start_time < vn_day_start_utc(next_day))
    if min_rate is not None:
        query = query.filter(models.JobShift.hourly_rate >= min_rate)
    if skill and skill.strip():
        # Whole-skill match inside the comma separated list, ignoring case and spaces.
        padded = ',' + func.coalesce(models.JobShift.required_skills, '') + ','
        listed = func.lower(func.replace(padded, ' ', ''))
        wanted = escape_like(skill.strip().lower().replace(' ', ''))
        query = query.filter(listed.like(f'%,{wanted},%', escape='\\'))
    if sort == 'rate_desc':
        return query.order_by(
            models.JobShift.hourly_rate.desc().nulls_last(), models.JobShift.start_time, models.JobShift.id
        )
    return query.order_by(models.JobShift.start_time, models.JobShift.id)


def own_application(shift: models.JobShift, student_id) -> models.Application | None:
    return next((a for a in shift.applications if a.student_id == student_id), None)


# ---- Employer shift edit --------------------------------------------------------------

NOTIFY_STATUSES = ('PENDING', 'INVITED', 'ACCEPTED')
LOCKED_STATUSES = ('ACCEPTED', 'LEAVE_REQUESTED')
LOCKED_FIELDS = ('start_time', 'end_time', 'location', 'latitude', 'longitude')
NOTIFY_FIELDS = (*LOCKED_FIELDS, 'hourly_rate')


def _changed_fields(shift: models.JobShift, changes: dict) -> dict:
    """Only the values that really differ from the stored ones."""
    result = {}
    for key, value in changes.items():
        if key in ('start_time', 'end_time'):
            value = utc_naive(value)
        elif key == 'required_skills':
            value = ','.join(x.strip() for x in value if x.strip())
        elif key == 'description':
            value = value.strip()
        if value != getattr(shift, key):
            result[key] = value
    return result


def _validate_merged(shift: models.JobShift, changed: dict) -> None:
    start = changed.get('start_time', shift.start_time)
    end = changed.get('end_time', shift.end_time)
    if end <= start:
        raise HTTPException(422, 'Giờ kết thúc phải sau giờ bắt đầu')
    if start <= datetime.utcnow():
        raise HTTPException(422, 'Thời gian bắt đầu phải ở tương lai')
    latitude = changed.get('latitude', shift.latitude)
    longitude = changed.get('longitude', shift.longitude)
    if (latitude is None) != (longitude is None):
        raise HTTPException(422, 'Cần nhập đủ vĩ độ và kinh độ')


def _check_locks(shift: models.JobShift, changed: dict, accepted: int, has_locked: bool) -> None:
    if has_locked:
        if any(key in changed for key in LOCKED_FIELDS):
            raise HTTPException(
                409, 'Đã có sinh viên nhận ca nên không thể đổi thời gian hoặc địa điểm của ca'
            )
        if 'hourly_rate' in changed and (shift.hourly_rate or 0) > changed['hourly_rate']:
            raise HTTPException(409, 'Đã có sinh viên nhận ca nên không thể giảm mức lương')
    if 'required_workers' in changed and changed['required_workers'] < accepted:
        raise HTTPException(
            409, f'Ca đã có {accepted} sinh viên được nhận, không thể giảm số lượng xuống thấp hơn'
        )


def lock_shift_for_edit(db: Session, shift_id, employer_id) -> models.JobShift:
    """Lock the shift's applications (by id), then the shift: the order accept and respond use."""
    owned = db.query(models.JobShift.id).filter_by(id=shift_id, employer_id=employer_id).first()
    if not owned:
        raise HTTPException(404, 'Không tìm thấy ca làm')
    db.query(models.Application.id).filter_by(shift_id=shift_id).order_by(
        models.Application.id
    ).with_for_update().all()
    return db.query(models.JobShift).filter_by(id=shift_id).with_for_update().populate_existing().one()


def apply_shift_update(db: Session, shift: models.JobShift, changes: dict) -> None:
    if shift.start_time <= datetime.utcnow():
        raise HTTPException(409, 'Ca đã bắt đầu nên không thể chỉnh sửa')
    changed = _changed_fields(shift, changes)
    _validate_merged(shift, changed)
    statuses = [row.status for row in db.query(models.Application.status).filter_by(shift_id=shift.id)]
    # A pending leave request may still be refused, so it keeps its seat.
    accepted = sum(s in LOCKED_STATUSES for s in statuses)
    _check_locks(shift, changed, accepted, accepted > 0)
    for key, value in changed.items():
        setattr(shift, key, value)
    if 'required_workers' in changed:
        if shift.status == 'OPEN' and accepted >= shift.required_workers:
            shift.status = 'FULL'
        elif shift.status == 'FULL' and accepted < shift.required_workers:
            shift.status = 'OPEN'
    if 'title' in changed:
        sync_schedule_titles(db, shift)
    if any(key in changed for key in NOTIFY_FIELDS):
        notify_shift_changed(db, shift)


def sync_schedule_titles(db: Session, shift: models.JobShift) -> None:
    application_ids = db.query(models.Application.id).filter_by(shift_id=shift.id).scalar_subquery()
    db.query(models.Schedule).filter(
        models.Schedule.application_id.in_(application_ids), models.Schedule.source == 'SHIFT'
    ).update({'title': f'Ca làm: {shift.title}'}, synchronize_session=False)


def notify_shift_changed(db: Session, shift: models.JobShift) -> None:
    rows = (
        db.query(models.Application.student_id)
        .filter(models.Application.shift_id == shift.id, models.Application.status.in_(NOTIFY_STATUSES))
        .all()
    )
    for (student_id,) in rows:
        db.add(
            build_notification(
                db,
                user_id=student_id,
                shift_id=shift.id,
                title='Ca làm đã được cập nhật',
                body=f'Doanh nghiệp vừa thay đổi thông tin ca {shift.title}. Vui lòng xem lại thời gian, địa điểm và mức lương.',
                kind='APPLICATION',
            )
        )
