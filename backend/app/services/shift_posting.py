"""Posting shifts: quota, creation and the notifications to students."""

from collections.abc import Sequence
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy.orm import Session, selectinload

from .. import models
from ..matching import match_student_shift, utc_naive
from ..schemas.shifts import ShiftDetails, ShiftSlot
from .account_data import active_students
from .notifications import build_notification
from .plans_payments import ensure_subscription
from .shifts import VN_UTC_OFFSET

MATCH_SCORE = 80  # students at or above this score are told about a new shift


def require_posting_employer(user: models.User) -> None:
    if user.role != 'EMPLOYER' or not user.employer_profile:
        raise HTTPException(403, 'Chỉ doanh nghiệp mới được tạo ca')
    if not user.employer_profile.is_verified:
        raise HTTPException(403, 'Doanh nghiệp cần được xác minh trước khi đăng ca')


def reserve_posts(db: Session, employer_id, count: int) -> None:
    """Take `count` posts from the employer's plan, or raise without taking any."""
    # Lock the employer even when its subscription row does not exist yet.
    db.query(models.Employer).filter(models.Employer.user_id == employer_id).with_for_update().one()
    subscription = ensure_subscription(db, employer_id, lock=True)
    plan = db.query(models.EmployerPlan).filter(models.EmployerPlan.id == subscription.plan_id).first()
    if not plan:
        raise HTTPException(403, 'Gói đăng ca hiện không khả dụng')
    if subscription.expires_at is not None and subscription.expires_at <= datetime.utcnow():
        plan = db.query(models.EmployerPlan).filter_by(code='FREE').one()
        subscription.plan_id = plan.id
        subscription.posts_used = subscription.free_posts_used
        subscription.purchased_post_limit = None
        subscription.purchased_name = None
        subscription.purchased_price = None
        subscription.expires_at = None
    limit = subscription.purchased_post_limit if plan.code != 'FREE' else plan.post_limit
    if limit is not None:
        remaining = max(limit - subscription.posts_used, 0)
        if remaining == 0:
            raise HTTPException(402, 'Bạn đã dùng hết lượt đăng ca của gói hiện tại. Vui lòng mua gói mới.')
        if count > remaining:
            raise HTTPException(
                402,
                f'Cần {count} lượt đăng nhưng gói hiện tại chỉ còn {remaining} lượt. '
                'Vui lòng bớt ngày hoặc mua gói mới.',
            )
    subscription.posts_used += count
    if plan.code == 'FREE':
        subscription.free_posts_used += count


def _vn(value: datetime) -> datetime:
    return value + VN_UTC_OFFSET


def _checked_times(slots: Sequence[ShiftSlot]) -> list[tuple[datetime, datetime]]:
    """Slots as naive UTC in time order; the message names the day when there are several."""
    times = sorted((utc_naive(slot.start_time), utc_naive(slot.end_time)) for slot in slots)
    now = datetime.utcnow()
    previous_end = None
    for start, end in times:
        day = f' (ngày {_vn(start):%d/%m/%Y})' if len(times) > 1 else ''
        if end <= start:
            raise HTTPException(422, 'Giờ kết thúc phải sau giờ bắt đầu' + day)
        if start <= now:
            raise HTTPException(422, 'Thời gian bắt đầu phải ở tương lai' + day)
        if previous_end is not None and start < previous_end:
            raise HTTPException(422, 'Các ca đăng cùng lúc không được trùng giờ nhau' + day)
        previous_end = end
    return times


def add_shifts(
    db: Session, employer_id, details: ShiftDetails, slots: Sequence[ShiftSlot]
) -> list[models.JobShift]:
    shifts = [
        models.JobShift(
            employer_id=employer_id,
            title=details.title,
            description=details.description,
            location=details.location,
            start_time=start,
            end_time=end,
            hourly_rate=details.hourly_rate,
            required_workers=details.required_workers,
            required_skills=','.join(details.required_skills),
            latitude=details.latitude,
            longitude=details.longitude,
        )
        for start, end in _checked_times(slots)
    ]
    db.add_all(shifts)
    db.flush()
    return shifts


def _day_range(shifts: list[models.JobShift]) -> str:
    return f'từ {_vn(shifts[0].start_time):%d/%m} đến {_vn(shifts[-1].start_time):%d/%m}'


def _match_text(matches: list[tuple[models.JobShift, int]]) -> tuple[str, str]:
    shift, score = matches[0]
    # This text names no employer, so a demo shift carries the label in its title.
    label = models.SIMULATED_LABEL if shift.employer.is_simulated else ''
    if len(matches) == 1:
        return f'{label}Có ca làm phù hợp', f'{shift.title} phù hợp {score}% với hồ sơ và lịch của bạn.'
    days = _day_range([item for item, _ in matches])
    return (
        f'{label}Có {len(matches)} ca làm phù hợp',
        f'{shift.title}: {len(matches)} ca {days} phù hợp với hồ sơ và lịch của bạn.',
    )


def _follow_text(company: str, shifts: list[models.JobShift]) -> tuple[str, str]:
    first = shifts[0]
    hint = 'Xem thời gian và điều kiện trước khi ứng tuyển.'
    if len(shifts) == 1:
        return f'{company} vừa đăng ca mới', f'{first.title} tại {first.location}. {hint}'
    return (
        f'{company} vừa đăng {len(shifts)} ca mới',
        f'{first.title} tại {first.location}, {_day_range(shifts)}. {hint}',
    )


def notify_new_shifts(db: Session, employer: models.Employer, shifts: list[models.JobShift]) -> int:
    """Tell each student at most once, however many shifts were posted; returns how many match."""
    followers = {
        row.student_id for row in db.query(models.EmployerFollow).filter_by(employer_id=employer.user_id)
    }

    def notify(student_id, about: list[models.JobShift], text: tuple[str, str], kind: str) -> None:
        # Without a single shift to point at, the link goes to the shift list.
        shift_id = about[0].id if len(about) == 1 else None
        title, body = text
        db.add(
            build_notification(db, user_id=student_id, shift_id=shift_id, title=title, body=body, kind=kind)
        )

    matched = 0
    for student in active_students(db).options(selectinload(models.Student.schedules)):
        scored = [(shift, match_student_shift(student, shift)['score']) for shift in shifts]
        matches = [(shift, score) for shift, score in scored if score >= MATCH_SCORE]
        if not matches:
            continue
        matched += 1
        if student.user_id not in followers:
            notify(student.user_id, [shift for shift, _ in matches], _match_text(matches), 'MATCH')
    for student_id in followers:
        notify(student_id, shifts, _follow_text(employer.display_name, shifts), 'FOLLOWED_EMPLOYER')
    return matched
