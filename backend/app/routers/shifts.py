import uuid
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import models
from ..core.deps import get_db, require_role, user_or_401
from ..matching import match_student_shift, utc_naive
from ..schemas.shifts import ShiftCreate, ShiftStatusUpdate, ShiftUpdate
from ..services.account_data import active_students
from ..services.notifications import build_notification
from ..services.plans_payments import ensure_subscription
from ..services.shifts import (
    apply_shift_update,
    lock_shift_for_edit,
    own_application,
    shift_dict,
    student_shift_query,
    utc_aware,
)

router = APIRouter()


@router.get('/api/shifts')
def list_shifts(
    response: Response,
    status_filter: str | None = Query(default=None, alias='status'),
    q: str | None = Query(default=None, max_length=100),
    date_from: date | None = None,
    date_to: date | None = None,
    min_rate: float | None = Query(default=None, ge=0),
    skill: str | None = Query(default=None, max_length=50),
    sort: Literal['start_time', 'rate_desc'] = 'start_time',
    limit: int | None = Query(default=None, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: models.User = Depends(user_or_401),
    db: Session = Depends(get_db),
):
    if user.role == 'STUDENT':
        if date_from and date_to and date_from > date_to:
            raise HTTPException(422, 'Ngày bắt đầu phải trước ngày kết thúc')
        query = student_shift_query(
            db, q=q, date_from=date_from, date_to=date_to, min_rate=min_rate, skill=skill, sort=sort
        )
        if status_filter:
            query = query.filter(models.JobShift.status == status_filter.upper())
        total = query.order_by(None).with_entities(func.count(models.JobShift.id)).scalar()
        response.headers['X-Total-Count'] = str(total)
        query = query.offset(offset)
        if limit is not None:
            query = query.limit(limit)
        return [_student_shift_item(shift, user.id) for shift in query.all()]
    query = (
        db.query(models.JobShift)
        .options(selectinload(models.JobShift.applications), joinedload(models.JobShift.employer))
        .order_by(models.JobShift.start_time.asc())
    )
    if user.role == 'EMPLOYER':
        query = query.filter(models.JobShift.employer_id == user.id)
    elif user.role != 'ADMIN':
        raise HTTPException(403, 'Tài khoản không có quyền truy cập')
    if status_filter:
        query = query.filter(models.JobShift.status == status_filter.upper())
    shifts = query.all()
    response.headers['X-Total-Count'] = str(len(shifts))
    return [shift_dict(s) for s in shifts]


def _student_shift_item(shift: models.JobShift, student_id: uuid.UUID) -> dict:
    application = own_application(shift, student_id)
    return {
        **shift_dict(shift),
        'application_id': str(application.id) if application else None,
        'application_status': application.status if application else None,
    }


@router.post('/api/shifts', status_code=201)
def create_shift(req: ShiftCreate, user: models.User = Depends(user_or_401), db: Session = Depends(get_db)):
    if user.role != 'EMPLOYER' or not user.employer_profile:
        raise HTTPException(403, 'Chỉ doanh nghiệp mới được tạo ca')
    if not user.employer_profile.is_verified:
        raise HTTPException(403, 'Doanh nghiệp cần được xác minh trước khi đăng ca')
    # Lock the employer even when its subscription row does not exist yet.
    db.query(models.Employer).filter(models.Employer.user_id == user.id).with_for_update().one()
    subscription = ensure_subscription(db, user.id, lock=True)
    plan = db.query(models.EmployerPlan).filter(models.EmployerPlan.id == subscription.plan_id).first()
    if not plan:
        raise HTTPException(403, 'Gói đăng ca hiện không khả dụng')
    if subscription.expires_at is not None and subscription.expires_at <= datetime.utcnow():
        free_plan = db.query(models.EmployerPlan).filter_by(code='FREE').one()
        subscription.plan_id = free_plan.id
        subscription.posts_used = subscription.free_posts_used
        subscription.purchased_post_limit = None
        subscription.purchased_name = None
        subscription.purchased_price = None
        subscription.expires_at = None
        plan = free_plan
    limit = subscription.purchased_post_limit if plan.code != 'FREE' else plan.post_limit
    if limit is not None and subscription.posts_used >= limit:
        raise HTTPException(402, 'Bạn đã dùng hết lượt đăng ca của gói hiện tại. Vui lòng mua gói mới.')
    start, end = utc_naive(req.start_time), utc_naive(req.end_time)
    if end <= start:
        raise HTTPException(422, 'Giờ kết thúc phải sau giờ bắt đầu')
    if start <= datetime.utcnow():
        raise HTTPException(422, 'Thời gian bắt đầu phải ở tương lai')
    shift = models.JobShift(
        employer_id=user.id,
        title=req.title,
        description=req.description,
        location=req.location,
        start_time=start,
        end_time=end,
        hourly_rate=req.hourly_rate,
        required_workers=req.required_workers,
        required_skills=','.join(req.required_skills),
        latitude=req.latitude,
        longitude=req.longitude,
    )
    db.add(shift)
    db.flush()
    subscription.posts_used += 1
    if plan.code == 'FREE':
        subscription.free_posts_used += 1
    students = active_students(db).options(selectinload(models.Student.schedules)).all()
    follower_ids = {
        follow.student_id for follow in db.query(models.EmployerFollow).filter_by(employer_id=user.id).all()
    }
    matched = 0
    for student in students:
        result = match_student_shift(student, shift)
        if result['score'] >= 80:
            matched += 1
            if student.user_id not in follower_ids:
                db.add(
                    build_notification(
                        db,
                        user_id=student.user_id,
                        shift_id=shift.id,
                        title='Có ca làm phù hợp',
                        body=f'{shift.title} phù hợp {result["score"]}% với hồ sơ và lịch của bạn.',
                        kind='MATCH',
                    )
                )
    for student_id in follower_ids:
        db.add(
            build_notification(
                db,
                user_id=student_id,
                shift_id=shift.id,
                title=f'{user.employer_profile.company_name} vừa đăng ca mới',
                body=f'{shift.title} tại {shift.location}. Xem thời gian và điều kiện trước khi ứng tuyển.',
                kind='FOLLOWED_EMPLOYER',
            )
        )
    db.commit()
    db.refresh(shift)
    return {**shift_dict(shift), 'matched_students': matched}


@router.patch('/api/shifts/{shift_id}/status')
def update_shift_status(
    shift_id: uuid.UUID,
    req: ShiftStatusUpdate,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    shift = (
        db.query(models.JobShift)
        .filter(models.JobShift.id == shift_id, models.JobShift.employer_id == user.id)
        .with_for_update()
        .first()
    )
    if not shift:
        raise HTTPException(404, 'Không tìm thấy ca làm')
    if req.status not in {'OPEN', 'CLOSED'}:
        raise HTTPException(422, 'Trạng thái chỉ có thể là OPEN hoặc CLOSED')
    if req.status == 'OPEN':
        if shift.start_time <= datetime.utcnow():
            raise HTTPException(409, 'Không thể mở lại ca đã bắt đầu')
        accepted = db.query(models.Application).filter_by(shift_id=shift.id, status='ACCEPTED').count()
        if accepted >= shift.required_workers:
            raise HTTPException(409, 'Ca đã đủ người')
    shift.status = req.status
    db.commit()
    return {'id': str(shift.id), 'status': shift.status}


@router.patch('/api/shifts/{shift_id}')
def update_shift(
    shift_id: uuid.UUID,
    req: ShiftUpdate,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    shift = lock_shift_for_edit(db, shift_id, user.id)
    apply_shift_update(db, shift, req.model_dump(exclude_unset=True))
    db.commit()
    db.refresh(shift)
    return shift_dict(shift)


@router.get('/api/shifts/{shift_id}')
def get_shift(shift_id: uuid.UUID, user: models.User = Depends(user_or_401), db: Session = Depends(get_db)):
    shift = (
        db.query(models.JobShift)
        .options(joinedload(models.JobShift.applications), joinedload(models.JobShift.employer))
        .filter(models.JobShift.id == shift_id)
        .first()
    )
    if not shift:
        raise HTTPException(404, 'Không tìm thấy ca làm')
    if user.role == 'EMPLOYER' and shift.employer_id != user.id:
        raise HTTPException(404, 'Không tìm thấy ca làm')
    if user.role == 'STUDENT':
        application = own_application(shift, user.id)
        if shift.status != 'OPEN' and not application:
            raise HTTPException(404, 'Không tìm thấy ca làm')
        return {**shift_dict(shift), **_student_view(db, user, shift, application)}
    if user.role not in {'EMPLOYER', 'ADMIN'}:
        raise HTTPException(403, 'Tài khoản không có quyền truy cập')
    return shift_dict(shift)


def _student_view(
    db: Session, user: models.User, shift: models.JobShift, application: models.Application | None
) -> dict:
    """What a student sees of a shift: match, and the state of their own application."""
    own = {
        'application_id': None,
        'application_status': None,
        'checked_in_at': None,
        'checked_out_at': None,
        'completed_at': None,
        'reviewed': False,
        'cancellation_reason': None,
        'cancellation_requested_by': None,
        'invitation_id': None,
    }
    if application is None:
        match = match_student_shift(user.student_profile, shift)
        return {**own, **match_fields(match), 'applied': False}
    reviewed = (
        db.query(models.Review).filter_by(application_id=application.id, reviewer_role='STUDENT').first()
        is not None
    )
    own.update(
        application_id=str(application.id),
        application_status=application.status,
        checked_in_at=utc_aware(application.checked_in_at),
        checked_out_at=utc_aware(application.checked_out_at),
        completed_at=utc_aware(application.completed_at),
        reviewed=reviewed,
        cancellation_reason=application.cancellation_reason,
        cancellation_requested_by=application.cancellation_requested_by,
        invitation_id=str(application.id) if application.status == 'INVITED' else None,
    )
    applied = application.status not in {'INVITED', 'WITHDRAWN'}
    if application.status in {'ACCEPTED', 'COMPLETED'}:
        reasons = (application.match_reasons or '').split(', ') if application.match_reasons else []
        return {
            **own,
            'match_score': application.match_score,
            'match_reasons': reasons,
            'available': False,
            'applied': applied,
        }
    return {**own, **match_fields(match_student_shift(user.student_profile, shift)), 'applied': applied}


def match_fields(match: dict) -> dict:
    return {
        'match_score': match['score'],
        'match_reasons': match['reasons'],
        'available': match['available'],
    }


@router.get('/api/candidates')
def candidates(
    shift_id: uuid.UUID | None = None,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    query = db.query(models.JobShift).filter(models.JobShift.employer_id == user.id)
    shift = (
        query.filter(models.JobShift.id == shift_id).first()
        if shift_id
        else query.filter(models.JobShift.status == 'OPEN')
        .order_by(models.JobShift.created_at.desc())
        .first()
    )
    if not shift:
        if shift_id:
            raise HTTPException(404, 'Không tìm thấy ca làm')
        return []
    students = active_students(db).options(selectinload(models.Student.schedules)).all()
    result = []
    for student in students:
        match = match_student_shift(student, shift)
        if not match['available']:
            continue
        result.append(
            {
                'id': str(student.user_id),
                'name': student.full_name,
                'university': student.university,
                'major': student.major,
                'skills': [x.strip() for x in (student.skills or '').split(',') if x.strip()],
                'rating': student.average_rating,
                'match_score': match['score'],
                'match_reasons': match['reasons'],
            }
        )
    return sorted(result, key=lambda item: item['match_score'], reverse=True)
