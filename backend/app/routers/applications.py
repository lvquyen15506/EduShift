import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import models
from ..core.deps import get_db, require_role, user_or_401
from ..matching import match_student_shift
from ..schemas.applications import (
    ApplicationCreate,
    CancellationRequest,
    InvitationCreate,
    InvitationResponse,
    LeaveDecision,
    ReviewCreate,
)
from ..services.account_data import active_students
from ..services.avatars import avatar_url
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
    # Lock order: the application row (if any) first, then the shift, like accept and respond.
    existing = (
        db.query(models.Application)
        .filter_by(shift_id=shift_id, student_id=req.student_id)
        .with_for_update()
        .first()
    )
    shift = (
        db.query(models.JobShift)
        .filter(models.JobShift.id == shift_id, models.JobShift.employer_id == user.id)
        .with_for_update()
        .first()
    )
    if not shift:
        raise HTTPException(404, 'Không tìm thấy ca làm')
    if shift.status != 'OPEN' or shift.start_time <= datetime.utcnow():
        raise HTTPException(409, 'Ca không còn nhận ứng viên')
    student = (
        active_students(db)
        .options(selectinload(models.Student.schedules))
        .filter(models.Student.user_id == req.student_id)
        .first()
    )
    if not student:
        raise HTTPException(404, 'Không tìm thấy sinh viên')
    if existing and existing.status != 'WITHDRAWN':
        raise HTTPException(409, 'Sinh viên đã có đơn hoặc lời mời cho ca này')
    match = match_student_shift(student, shift)
    if not match['available']:
        raise HTTPException(409, 'Ca không phù hợp lịch sinh viên')
    if existing:  # (student_id, shift_id) is unique: a withdrawn row is reused
        application = existing
        application.status = 'INVITED'
        application.match_score = match['score']
        application.match_reasons = ', '.join(match['reasons'])
        application.applied_at = datetime.utcnow()
    else:
        application = models.Application(
            student_id=student.user_id,
            shift_id=shift.id,
            status='INVITED',
            match_score=match['score'],
            match_reasons=', '.join(match['reasons']),
        )
        db.add(application)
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
    try:
        db.commit()
    except IntegrityError as exc:  # a concurrent first application or invitation
        db.rollback()
        raise HTTPException(409, 'Sinh viên đã có đơn hoặc lời mời cho ca này') from exc
    return {'id': str(application.id), 'status': 'INVITED'}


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
    if application.status != 'PENDING':
        raise HTTPException(409, 'Đơn ứng tuyển không còn chờ duyệt')
    shift = (
        db.query(models.JobShift).filter(models.JobShift.id == application.shift_id).with_for_update().first()
    )
    if shift.status != 'OPEN' or shift.start_time <= datetime.utcnow():
        raise HTTPException(409, 'Ca làm không còn nhận ứng viên')
    accepted = (
        db.query(models.Application)
        .filter(models.Application.shift_id == shift.id, models.Application.status == 'ACCEPTED')
        .count()
    )
    if accepted >= shift.required_workers:
        raise HTTPException(409, 'Ca làm đã đủ người')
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
    if accepted + 1 >= shift.required_workers:
        shift.status = 'FULL'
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
    if application.status != 'PENDING':
        raise HTTPException(409, 'Đơn không còn chờ duyệt')
    application.status = 'REJECTED'
    db.add(
        build_notification(
            db,
            user_id=application.student_id,
            shift_id=application.shift_id,
            title='Kết quả ứng tuyển',
            body=f'Đơn ứng tuyển ca {application.shift.title} chưa được chấp nhận.',
            kind='APPLICATION',
        )
    )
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
        if shift.status != 'OPEN' or shift.start_time <= datetime.utcnow():
            raise HTTPException(409, 'Ca không còn nhận ứng viên')
        accepted = db.query(models.Application).filter_by(shift_id=shift.id, status='ACCEPTED').count()
        if accepted >= shift.required_workers:
            raise HTTPException(409, 'Ca đã đủ người')
        application.status = 'ACCEPTED'
        db.add(
            models.Schedule(
                student_id=user.id,
                application_id=application.id,
                title=f'Ca làm: {shift.title}',
                type='WORK',
                source='SHIFT',
                start_time=shift.start_time,
                end_time=shift.end_time,
            )
        )
        if accepted + 1 >= shift.required_workers:
            shift.status = 'FULL'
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
