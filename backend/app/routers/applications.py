import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import models
from ..core.deps import get_db, require_role, user_or_401
from ..matching import match_student_shift
from ..schemas.applications import (
    ApplicationCreate,
    BulkDecision,
    BulkInvitationCreate,
    CancellationRequest,
    InvitationCreate,
    InvitationResponse,
    LeaveDecision,
    ReviewCreate,
)
from ..services.account_data import active_students
from ..services.avatars import avatar_url
from ..services.hiring import (
    accept_pending,
    assign_seat,
    invite,
    lock_shift_for_invitations,
    lock_students,
    reject_pending,
)
from ..services.notifications import build_notification
from ..services.schedules import remove_shift_schedule
from ..services.shifts import utc_aware

router = APIRouter()


@router.post('/api/applications', status_code=201)
def apply_shift(
    req: ApplicationCreate, user: models.User = Depends(user_or_401), db: Session = Depends(get_db)
):
    if user.role != 'STUDENT':
        raise HTTPException(403, 'Chỉ sinh viên mới được ứng tuyển')
    shift = db.query(models.JobShift).filter(models.JobShift.id == req.shift_id).first()
    if not shift:
        raise HTTPException(404, 'Không tìm thấy ca làm')
    if shift.status != 'OPEN' or shift.start_time <= datetime.utcnow():
        raise HTTPException(409, 'Ca làm không còn nhận ứng tuyển')
    existing = (
        db.query(models.Application)
        .filter_by(student_id=user.id, shift_id=shift.id)
        .with_for_update()
        .first()
    )
    if existing and existing.status != 'WITHDRAWN':
        raise HTTPException(409, 'Bạn đã ứng tuyển ca này')
    match = match_student_shift(user.student_profile, shift)
    if existing:
        application = existing
        application.status = 'PENDING'
        application.match_score = match['score']
        application.match_reasons = ', '.join(match['reasons'])
        application.applied_at = datetime.utcnow()
    else:
        application = models.Application(
            student_id=user.id,
            shift_id=shift.id,
            match_score=match['score'],
            match_reasons=', '.join(match['reasons']),
        )
        db.add(application)
    db.add(
        build_notification(
            db,
            user_id=shift.employer_id,
            shift_id=shift.id,
            title='Ứng viên mới cho ca làm',
            body=f'{user.student_profile.full_name} vừa ứng tuyển {shift.title}.',
            kind='APPLICATION',
        )
    )
    try:
        db.commit()
    except IntegrityError as exc:  # a concurrent first application by the same student
        db.rollback()
        raise HTTPException(409, 'Bạn đã ứng tuyển ca này') from exc
    return {
        'message': 'Ứng tuyển thành công',
        'application_id': str(application.id),
        'match_score': application.match_score,
    }


@router.post('/api/applications/{application_id}/withdraw')
def withdraw_application(
    application_id: uuid.UUID,
    user: models.User = Depends(require_role('STUDENT')),
    db: Session = Depends(get_db),
):
    application = (
        db.query(models.Application)
        .filter_by(id=application_id, student_id=user.id)
        .with_for_update()
        .first()
    )
    if not application:
        raise HTTPException(404, 'Không tìm thấy đơn ứng tuyển')
    if application.status != 'PENDING':
        raise HTTPException(409, 'Chỉ có thể rút đơn đang chờ doanh nghiệp duyệt')
    application.status = 'WITHDRAWN'
    db.add(
        build_notification(
            db,
            user_id=application.shift.employer_id,
            shift_id=application.shift_id,
            title='Ứng viên đã rút đơn',
            body=f'{user.student_profile.full_name} đã rút đơn ứng tuyển ca {application.shift.title}.',
            kind='APPLICATION',
        )
    )
    db.commit()
    return {'id': str(application.id), 'status': application.status}


@router.post('/api/shifts/{shift_id}/invitations', status_code=201)
def invite_student(
    shift_id: uuid.UUID,
    req: InvitationCreate,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    shift, existing = lock_shift_for_invitations(db, shift_id, user.id, [req.student_id])
    student = _students_with_schedules(db, [req.student_id]).get(req.student_id)
    application = invite(db, shift, student, existing.get(req.student_id))
    db.commit()
    return {'id': str(application.id), 'status': 'INVITED'}


@router.post('/api/shifts/{shift_id}/invitations/bulk')
def invite_students(
    shift_id: uuid.UUID,
    req: BulkInvitationCreate,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    """Invite several students; one that cannot be invited does not stop the others."""
    student_ids = list(dict.fromkeys(req.student_ids))
    shift, existing = lock_shift_for_invitations(db, shift_id, user.id, student_ids)
    students = _students_with_schedules(db, student_ids)
    results = [
        _outcome(
            student_id, lambda key=student_id: invite(db, shift, students.get(key), existing.get(key)).status
        )
        for student_id in student_ids
    ]
    db.commit()
    return _summary(results)


@router.post('/api/shifts/{shift_id}/applications/decide')
def decide_applications(
    shift_id: uuid.UUID,
    req: BulkDecision,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    """Accept or reject several applications, in the order sent; seats go to the first ones."""
    if not db.query(models.JobShift.id).filter_by(id=shift_id, employer_id=user.id).first():
        raise HTTPException(404, 'Không tìm thấy ca làm')
    wanted = list(dict.fromkeys(req.application_ids))
    rows = (
        db.query(models.Application)
        .filter(models.Application.shift_id == shift_id, models.Application.id.in_(wanted))
        .order_by(models.Application.id)
        .with_for_update()
        .all()
    )
    applications = {row.id: row for row in rows}
    shift = db.query(models.JobShift).filter_by(id=shift_id).with_for_update().one()
    if req.action == 'ACCEPT':
        lock_students(db, [row.student_id for row in rows])

    def decide(application_id: uuid.UUID) -> str:
        application = applications.get(application_id)
        if not application:
            raise HTTPException(404, 'Không tìm thấy đơn ứng tuyển')
        (accept_pending if req.action == 'ACCEPT' else reject_pending)(db, application, shift)
        return application.status

    results = [_outcome(item, lambda key=item: decide(key)) for item in wanted]
    db.commit()
    return _summary(results)


def _students_with_schedules(db: Session, student_ids: list[uuid.UUID]) -> dict[uuid.UUID, models.Student]:
    students = (
        active_students(db)
        .options(selectinload(models.Student.schedules))
        .filter(models.Student.user_id.in_(student_ids))
    )
    return {student.user_id: student for student in students}


def _outcome(item_id: uuid.UUID, action: Callable[[], str]) -> dict:
    """Run one step of a bulk action. Every rule is checked before anything is written."""
    try:
        return {'id': str(item_id), 'ok': True, 'status': action(), 'error': None}
    except HTTPException as exc:
        return {'id': str(item_id), 'ok': False, 'status': None, 'error': exc.detail}


def _summary(results: list[dict]) -> dict:
    return {'succeeded': sum(item['ok'] for item in results), 'results': results}


@router.get('/api/shifts/{shift_id}/applications')
def shift_applications(
    shift_id: uuid.UUID, user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)
):
    shift = (
        db.query(models.JobShift)
        .filter(models.JobShift.id == shift_id, models.JobShift.employer_id == user.id)
        .first()
    )
    if not shift:
        raise HTTPException(404, 'Không tìm thấy ca làm')
    applications = (
        db.query(models.Application)
        .options(joinedload(models.Application.student).joinedload(models.Student.user))
        .filter(models.Application.shift_id == shift_id, models.Application.status != 'WITHDRAWN')
        .order_by(models.Application.applied_at.desc())
        .all()
    )
    reviewed_ids = {
        review.application_id
        for review in db.query(models.Review)
        .filter(
            models.Review.reviewer_role == 'EMPLOYER',
            models.Review.application_id.in_([item.id for item in applications]),
        )
        .all()
    }
    return [
        {
            'id': str(item.id),
            'student_id': str(item.student_id),
            'name': item.student.full_name,
            'avatar_url': avatar_url(item.student.user),
            'avatar_data': None,  # deprecated, see services.profile.account_dict
            'university': item.student.university,
            'status': item.status,
            'match_score': item.match_score,
            'applied_at': utc_aware(item.applied_at).isoformat(),
            'checked_in_at': utc_aware(item.checked_in_at),
            'checked_out_at': utc_aware(item.checked_out_at),
            'completed_at': utc_aware(item.completed_at),
            'cancellation_reason': item.cancellation_reason,
            'cancellation_requested_by': item.cancellation_requested_by,
            'reviewed': item.id in reviewed_ids,
        }
        for item in applications
    ]


@router.patch('/api/applications/{application_id}/check-in')
def check_in(
    application_id: uuid.UUID,
    user: models.User = Depends(require_role('STUDENT')),
    db: Session = Depends(get_db),
):
    application = (
        db.query(models.Application)
        .filter_by(id=application_id, student_id=user.id)
        .with_for_update()
        .first()
    )
    if not application:
        raise HTTPException(404, 'Không tìm thấy ca đã nhận')
    now = datetime.utcnow()
    if application.status != 'ACCEPTED' or application.checked_in_at:
        raise HTTPException(409, 'Ca không thể check-in')
    if not application.shift.start_time - timedelta(minutes=30) <= now <= application.shift.end_time:
        raise HTTPException(409, 'Chỉ check-in từ 30 phút trước ca đến khi ca kết thúc')
    application.checked_in_at = now
    db.commit()
    return {'id': str(application.id), 'checked_in_at': now.replace(tzinfo=UTC)}


@router.patch('/api/applications/{application_id}/check-out')
def check_out(
    application_id: uuid.UUID,
    user: models.User = Depends(require_role('STUDENT')),
    db: Session = Depends(get_db),
):
    application = (
        db.query(models.Application)
        .filter_by(id=application_id, student_id=user.id)
        .with_for_update()
        .first()
    )
    if not application:
        raise HTTPException(404, 'Không tìm thấy ca đã nhận')
    now = datetime.utcnow()
    if application.status != 'ACCEPTED' or not application.checked_in_at or application.checked_out_at:
        raise HTTPException(409, 'Ca không thể check-out')
    if now < application.shift.end_time:
        raise HTTPException(409, 'Chỉ check-out sau khi ca kết thúc')
    application.checked_out_at = now
    db.add(
        build_notification(
            db,
            user_id=application.shift.employer_id,
            shift_id=application.shift_id,
            title='Sinh viên đã check-out',
            body=f'{user.student_profile.full_name} đã hoàn thành ca {application.shift.title}; vui lòng xác nhận chấm công.',
            kind='ATTENDANCE',
        )
    )
    db.commit()
    return {'id': str(application.id), 'checked_out_at': now.replace(tzinfo=UTC)}


@router.patch('/api/applications/{application_id}/complete')
def complete_application(
    application_id: uuid.UUID,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    application = (
        db.query(models.Application)
        .join(models.JobShift)
        .filter(models.Application.id == application_id, models.JobShift.employer_id == user.id)
        .with_for_update()
        .first()
    )
    if not application:
        raise HTTPException(404, 'Không tìm thấy ca đã nhận')
    if application.status != 'ACCEPTED' or not application.checked_out_at or application.completed_at:
        raise HTTPException(409, 'Ca chưa thể xác nhận hoàn thành')
    application.completed_at = datetime.utcnow()
    application.status = 'COMPLETED'
    db.add(
        build_notification(
            db,
            user_id=application.student_id,
            shift_id=application.shift_id,
            title='Ca làm đã hoàn thành',
            body=f'Chấm công ca {application.shift.title} đã được xác nhận. Bạn có thể đánh giá doanh nghiệp.',
            kind='ATTENDANCE',
        )
    )
    db.flush()
    remaining = (
        db.query(models.Application)
        .filter(models.Application.shift_id == application.shift_id, models.Application.status == 'ACCEPTED')
        .count()
    )
    if remaining == 0:
        application.shift.status = 'DONE'
    db.commit()
    return {
        'id': str(application.id),
        'status': application.status,
        'completed_at': application.completed_at.replace(tzinfo=UTC),
    }


@router.post('/api/applications/{application_id}/reviews', status_code=201)
def review_application(
    application_id: uuid.UUID,
    req: ReviewCreate,
    user: models.User = Depends(user_or_401),
    db: Session = Depends(get_db),
):
    application = db.query(models.Application).filter(models.Application.id == application_id).first()
    if not application or (user.id != application.student_id and user.id != application.shift.employer_id):
        raise HTTPException(404, 'Không tìm thấy ca đã hoàn thành')
    if application.status != 'COMPLETED':
        raise HTTPException(409, 'Chỉ đánh giá sau khi ca được xác nhận hoàn thành')
    role = 'STUDENT' if user.id == application.student_id else 'EMPLOYER'
    if db.query(models.Review).filter_by(application_id=application.id, reviewer_role=role).first():
        raise HTTPException(409, 'Bạn đã đánh giá ca này')
    db.add(
        models.Review(
            application_id=application.id, reviewer_role=role, rating=req.rating, comment=req.comment.strip()
        )
    )
    db.flush()
    if role == 'EMPLOYER':
        ratings = [
            row.rating
            for row in db.query(models.Review)
            .join(models.Application)
            .filter(
                models.Application.student_id == application.student_id,
                models.Review.reviewer_role == 'EMPLOYER',
            )
            .all()
        ]
        application.student.average_rating = round(sum(ratings) / len(ratings), 2)
    else:
        ratings = [
            row.rating
            for row in db.query(models.Review)
            .join(models.Application)
            .join(models.JobShift)
            .filter(
                models.JobShift.employer_id == application.shift.employer_id,
                models.Review.reviewer_role == 'STUDENT',
            )
            .all()
        ]
        application.shift.employer.average_rating = round(sum(ratings) / len(ratings), 2)
    db.commit()
    return {'application_id': str(application.id), 'reviewer_role': role, 'rating': req.rating}


@router.patch('/api/applications/{application_id}/accept')
def accept_application(
    application_id: uuid.UUID,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    application = (
        db.query(models.Application)
        .join(models.JobShift)
        .filter(models.Application.id == application_id, models.JobShift.employer_id == user.id)
        .with_for_update()
        .first()
    )
    if not application:
        raise HTTPException(404, 'Không tìm thấy đơn ứng tuyển')
    shift = db.query(models.JobShift).filter_by(id=application.shift_id).with_for_update().one()
    lock_students(db, [application.student_id])
    accept_pending(db, application, shift)
    db.commit()
    return {'id': str(application.id), 'status': application.status, 'shift_id': str(shift.id)}


@router.patch('/api/applications/{application_id}/reject')
def reject_application(
    application_id: uuid.UUID,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    application = (
        db.query(models.Application)
        .join(models.JobShift)
        .filter(models.Application.id == application_id, models.JobShift.employer_id == user.id)
        .with_for_update()
        .first()
    )
    if not application:
        raise HTTPException(404, 'Không tìm thấy đơn ứng tuyển')
    reject_pending(db, application, application.shift)
    db.commit()
    return {'id': str(application.id), 'status': application.status}


@router.post('/api/applications/{application_id}/cancel')
def cancel_accepted_application(
    application_id: uuid.UUID,
    req: CancellationRequest,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    application = (
        db.query(models.Application)
        .join(models.JobShift)
        .filter(models.Application.id == application_id, models.JobShift.employer_id == user.id)
        .with_for_update()
        .first()
    )
    if not application:
        raise HTTPException(404, 'Không tìm thấy ca đã nhận')
    if application.status not in {'ACCEPTED', 'LEAVE_REQUESTED'} or application.checked_in_at:
        raise HTTPException(409, 'Ca này không thể hủy')
    application.status = 'CANCELLED'
    application.cancellation_reason = req.reason.strip()
    application.cancellation_requested_by = 'EMPLOYER'
    application.cancellation_requested_at = datetime.utcnow()
    remove_shift_schedule(db, application)
    if application.shift.status == 'FULL':
        application.shift.status = 'OPEN'
    db.add(
        build_notification(
            db,
            user_id=application.student_id,
            shift_id=application.shift_id,
            title='Ca làm đã bị hủy',
            body=f'{user.employer_profile.company_name} đã hủy ca {application.shift.title}. Lý do: {application.cancellation_reason}',
            kind='APPLICATION',
        )
    )
    db.commit()
    return {'id': str(application.id), 'status': application.status}


@router.post('/api/applications/{application_id}/leave-request')
def request_leave(
    application_id: uuid.UUID,
    req: CancellationRequest,
    user: models.User = Depends(require_role('STUDENT')),
    db: Session = Depends(get_db),
):
    application = (
        db.query(models.Application)
        .filter_by(id=application_id, student_id=user.id)
        .with_for_update()
        .first()
    )
    if not application:
        raise HTTPException(404, 'Không tìm thấy ca đã nhận')
    if application.status != 'ACCEPTED' or application.checked_in_at:
        raise HTTPException(409, 'Ca này không thể xin nghỉ')
    if application.shift.start_time <= datetime.utcnow():
        raise HTTPException(409, 'Ca đã bắt đầu nên không thể xin nghỉ')
    application.status = 'LEAVE_REQUESTED'
    application.cancellation_reason = req.reason.strip()
    application.cancellation_requested_by = 'STUDENT'
    application.cancellation_requested_at = datetime.utcnow()
    db.add(
        build_notification(
            db,
            user_id=application.shift.employer_id,
            shift_id=application.shift_id,
            title='Sinh viên xin nghỉ ca',
            body=f'{user.student_profile.full_name} xin nghỉ ca {application.shift.title}. Lý do: {application.cancellation_reason}',
            kind='APPLICATION',
        )
    )
    db.commit()
    return {'id': str(application.id), 'status': application.status}


@router.patch('/api/applications/{application_id}/leave-request')
def decide_leave(
    application_id: uuid.UUID,
    req: LeaveDecision,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    application = (
        db.query(models.Application)
        .join(models.JobShift)
        .filter(models.Application.id == application_id, models.JobShift.employer_id == user.id)
        .with_for_update()
        .first()
    )
    if not application or application.status != 'LEAVE_REQUESTED':
        raise HTTPException(404, 'Không tìm thấy yêu cầu xin nghỉ')
    if req.approve:
        application.status = 'CANCELLED'
        remove_shift_schedule(db, application)
        if application.shift.status == 'FULL':
            application.shift.status = 'OPEN'
        title, body = (
            'Yêu cầu xin nghỉ đã được duyệt',
            f'Yêu cầu xin nghỉ ca {application.shift.title} của bạn đã được duyệt.',
        )
    else:
        application.status = 'ACCEPTED'
        application.cancellation_reason = None
        application.cancellation_requested_by = None
        application.cancellation_requested_at = None
        title, body = (
            'Yêu cầu xin nghỉ bị từ chối',
            f'Yêu cầu xin nghỉ ca {application.shift.title} bị từ chối.'
            + (f' Lý do: {req.reason.strip()}' if req.reason else ''),
        )
    db.add(
        build_notification(
            db,
            user_id=application.student_id,
            shift_id=application.shift_id,
            title=title,
            body=body,
            kind='APPLICATION',
        )
    )
    db.commit()
    return {'id': str(application.id), 'status': application.status}


@router.patch('/api/applications/{application_id}/respond')
def respond_invitation(
    application_id: uuid.UUID,
    req: InvitationResponse,
    user: models.User = Depends(require_role('STUDENT')),
    db: Session = Depends(get_db),
):
    application = (
        db.query(models.Application)
        .filter(models.Application.id == application_id, models.Application.student_id == user.id)
        .with_for_update()
        .first()
    )
    if not application:
        raise HTTPException(404, 'Không tìm thấy lời mời')
    if application.status != 'INVITED':
        raise HTTPException(409, 'Lời mời không còn hiệu lực')
    shift = (
        db.query(models.JobShift).filter(models.JobShift.id == application.shift_id).with_for_update().first()
    )
    if not req.accept:
        application.status = 'DECLINED'
    else:
        lock_students(db, [user.id])
        assign_seat(db, application, shift, 'Ca này trùng giờ với ca khác bạn đã nhận')
    db.add(
        build_notification(
            db,
            user_id=shift.employer_id,
            shift_id=shift.id,
            title='Sinh viên trả lời lời mời',
            body=f'{user.student_profile.full_name} đã {"nhận" if req.accept else "từ chối"} lời mời ca {shift.title}.',
            kind='INVITATION',
        )
    )
    db.commit()
    return {'id': str(application.id), 'status': application.status, 'shift_id': str(shift.id)}
