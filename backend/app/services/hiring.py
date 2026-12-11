"""Rules for giving a student a seat in a shift, shared by single and bulk actions.

Lock order everywhere: application rows (by id), then the shift, then the student rows (by id).
"""

import uuid
from collections.abc import Iterable
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models
from ..matching import match_student_shift
from .notifications import build_notification
from .shifts import LOCKED_STATUSES, WITHDRAWN

MIN_PENDING_INVITATIONS = 10
PENDING_INVITATIONS_PER_WORKER = 3


def seats_taken(db: Session, shift_id) -> int:
    """A pending leave request may still be refused, so it keeps its seat."""
    return (
        db.query(models.Application)
        .filter(models.Application.shift_id == shift_id, models.Application.status.in_(LOCKED_STATUSES))
        .count()
    )


def lock_students(db: Session, student_ids: Iterable) -> None:
    """Two employers accepting the same student at once must not both see a free calendar."""
    db.query(models.Student.user_id).filter(models.Student.user_id.in_(list(student_ids))).order_by(
        models.Student.user_id
    ).with_for_update(key_share=True).all()


def has_shift_conflict(db: Session, student_id, shift: models.JobShift) -> bool:
    """Only shifts already taken count; study hours are the student's own choice."""
    overlap = db.query(models.Schedule.id).filter(
        models.Schedule.student_id == student_id,
        models.Schedule.source == 'SHIFT',
        models.Schedule.start_time < shift.end_time,
        models.Schedule.end_time > shift.start_time,
    )
    return overlap.first() is not None


def taken_shift_hours(db: Session, student_id) -> list[tuple[uuid.UUID, datetime, datetime]]:
    """Application id and hours of the shifts a student holds that have not ended yet."""
    item = models.Schedule
    query = db.query(item.application_id, item.start_time, item.end_time)
    return query.filter(
        item.student_id == student_id, item.source == 'SHIFT', item.end_time > datetime.utcnow()
    ).all()


def assign_seat(db: Session, application: models.Application, shift: models.JobShift, conflict: str) -> None:
    """Accept one application. The caller holds the application, shift and student locks."""
    if shift.status != 'OPEN' or shift.start_time <= datetime.utcnow():
        raise HTTPException(
            409, 'Ca làm đã đủ người' if shift.status == 'FULL' else 'Ca làm không còn nhận ứng viên'
        )
    taken = seats_taken(db, shift.id)
    if taken >= shift.required_workers:
        raise HTTPException(409, 'Ca làm đã đủ người')
    if has_shift_conflict(db, application.student_id, shift):
        raise HTTPException(409, conflict)
    application.status = 'ACCEPTED'
    db.add(
        models.Schedule(
            student_id=application.student_id,
            application_id=application.id,
            title=f'Ca làm: {shift.title}',
            type='WORK',
            source='SHIFT',
            start_time=shift.start_time,
            end_time=shift.end_time,
        )
    )
    if taken + 1 >= shift.required_workers:
        shift.status = 'FULL'
    db.flush()


def accept_pending(db: Session, application: models.Application, shift: models.JobShift) -> None:
    if application.status != 'PENDING':
        raise HTTPException(409, 'Đơn ứng tuyển không còn chờ duyệt')
    assign_seat(db, application, shift, 'Sinh viên đã nhận ca khác trùng giờ')
    db.add(
        build_notification(
            db,
            user_id=application.student_id,
            shift_id=shift.id,
            title='Bạn đã được nhận vào ca làm',
            body=f'Ca {shift.title} đã được xếp vào lịch của bạn.',
            kind='APPLICATION',
        )
    )


def reject_pending(db: Session, application: models.Application, shift: models.JobShift) -> None:
    if application.status != 'PENDING':
        raise HTTPException(409, 'Đơn không còn chờ duyệt')
    application.status = 'REJECTED'
    db.add(
        build_notification(
            db,
            user_id=application.student_id,
            shift_id=shift.id,
            title='Kết quả ứng tuyển',
            body=f'Đơn ứng tuyển ca {shift.title} chưa được chấp nhận.',
            kind='APPLICATION',
        )
    )


def lock_shift_for_invitations(db: Session, shift_id, employer_id, student_ids) -> tuple:
    """Returns the open shift and the existing applications of these students, by student id."""
    existing = (
        db.query(models.Application)
        .filter(models.Application.shift_id == shift_id, models.Application.student_id.in_(student_ids))
        .order_by(models.Application.id)
        .with_for_update()
        .all()
    )
    # key_share: a student applying at this moment holds a foreign key lock on the shift.
    shift = (
        db.query(models.JobShift)
        .filter_by(id=shift_id, employer_id=employer_id)
        .with_for_update(key_share=True)
        .first()
    )
    if not shift:
        raise HTTPException(404, 'Không tìm thấy ca làm')
    if shift.status != 'OPEN' or shift.start_time <= datetime.utcnow():
        raise HTTPException(409, 'Ca không còn nhận ứng viên')
    return shift, {row.student_id: row for row in existing}


def lock_shift_and_invitations(db: Session, shift_id, employer_id) -> models.JobShift | None:
    """Same lock order as a student answering an invitation: applications, then the shift."""
    db.query(models.Application.id).filter_by(shift_id=shift_id, status='INVITED').order_by(
        models.Application.id
    ).with_for_update().all()
    return db.query(models.JobShift).filter_by(id=shift_id, employer_id=employer_id).with_for_update().first()


def withdraw_invitations(db: Session, shift: models.JobShift) -> None:
    """A closed shift takes nobody, so unanswered invitations end with it."""
    for application in db.query(models.Application).filter_by(shift_id=shift.id, status='INVITED').all():
        application.status = 'CANCELLED'
        application.cancellation_reason = 'Doanh nghiệp đã đóng tuyển nên lời mời không còn hiệu lực.'
        application.cancellation_requested_by = 'EMPLOYER'
        application.cancellation_requested_at = datetime.utcnow()
        db.add(
            build_notification(
                db,
                user_id=application.student_id,
                shift_id=shift.id,
                title='Lời mời không còn hiệu lực',
                body=f'{shift.employer.company_name} đã đóng tuyển ca {shift.title}.',
                kind='INVITATION',
            )
        )


def _can_invite_again(application: models.Application) -> bool:
    cancelled_by_employer = (
        application.status == 'CANCELLED' and application.cancellation_requested_by == 'EMPLOYER'
    )
    return application.status == WITHDRAWN or cancelled_by_employer


def _check_invitation_limit(db: Session, shift: models.JobShift) -> None:
    waiting = db.query(models.Application).filter_by(shift_id=shift.id, status='INVITED').count()
    limit = max(MIN_PENDING_INVITATIONS, PENDING_INVITATIONS_PER_WORKER * shift.required_workers)
    if waiting >= limit:
        raise HTTPException(409, f'Ca đã có {waiting} lời mời đang chờ trả lời, hãy đợi sinh viên phản hồi')


def invite(
    db: Session,
    shift: models.JobShift,
    student: models.Student | None,
    existing: models.Application | None,
) -> models.Application:
    """Invite one student. The caller holds the locks of lock_shift_for_invitations."""
    if not student:
        raise HTTPException(404, 'Không tìm thấy sinh viên')
    if existing and not _can_invite_again(existing):
        raise HTTPException(409, 'Sinh viên đã có đơn hoặc lời mời cho ca này')
    match = match_student_shift(student, shift)
    if not match['available']:
        raise HTTPException(409, 'Ca không phù hợp lịch sinh viên')
    _check_invitation_limit(db, shift)
    # (student_id, shift_id) is unique: the old row is reused
    application = existing or models.Application(student_id=student.user_id, shift_id=shift.id)
    application.status = 'INVITED'
    application.cancellation_reason = None
    application.cancellation_requested_by = None
    application.cancellation_requested_at = None
    application.match_score = match['score']
    application.match_reasons = ', '.join(match['reasons'])
    application.applied_at = datetime.utcnow()
    try:
        with db.begin_nested():
            db.add(application)
    except IntegrityError as exc:  # the student applied at the same moment
        raise HTTPException(409, 'Sinh viên đã có đơn hoặc lời mời cho ca này') from exc
    db.add(
        build_notification(
            db,
            user_id=student.user_id,
            shift_id=shift.id,
            title='Lời mời nhận ca làm',
            body=f'{shift.employer.company_name} mời bạn nhận ca {shift.title}.',
            kind='INVITATION',
        )
    )
    db.flush()
    return application
