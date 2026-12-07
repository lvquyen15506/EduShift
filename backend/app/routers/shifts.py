import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import models
from ..core.deps import get_db, require_role, user_or_401
from ..matching import match_student_shift, utc_naive
from ..schemas.shifts import ShiftCreate, ShiftStatusUpdate
from ..services.account_data import active_students
from ..services.notifications import build_notification
from ..services.plans_payments import ensure_subscription
from ..services.shifts import shift_dict

router = APIRouter()


@router.get('/api/shifts')
def list_shifts(
    status_filter: str | None = Query(default=None, alias='status'),
    user: models.User = Depends(user_or_401),
    db: Session = Depends(get_db),
):
    query = (
        db.query(models.JobShift)
        .options(selectinload(models.JobShift.applications), joinedload(models.JobShift.employer))
        .order_by(models.JobShift.start_time.asc())
    )
    if user.role == 'EMPLOYER':
        query = query.filter(models.JobShift.employer_id == user.id)
    elif user.role == 'STUDENT':
        query = query.filter(models.JobShift.status == 'OPEN')
    elif user.role != 'ADMIN':
        raise HTTPException(403, 'Tài khoản không có quyền truy cập')
    if status_filter:
        query = query.filter(models.JobShift.status == status_filter.upper())
    return [shift_dict(s) for s in query.all()]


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
        own_application = next(
            (application for application in shift.applications if application.student_id == user.id), None
        )
        if shift.status != 'OPEN' and not own_application:
            raise HTTPException(404, 'Không tìm thấy ca làm')
        match = match_student_shift(user.student_profile, shift)
        if own_application and own_application.status in {'ACCEPTED', 'COMPLETED'}:
            reviewed = (
                db.query(models.Review)
                .filter_by(application_id=own_application.id, reviewer_role='STUDENT')
                .first()
                is not None
            )
            return {
                **shift_dict(shift),
                'match_score': own_application.match_score,
                'match_reasons': own_application.match_reasons.split(', '),
                'available': False,
                'applied': True,
                'application_id': str(own_application.id),
                'application_status': own_application.status,
                'checked_in_at': own_application.checked_in_at,
                'checked_out_at': own_application.checked_out_at,
                'completed_at': own_application.completed_at,
                'reviewed': reviewed,
            }
        return {
            **shift_dict(shift),
            'match_score': match['score'],
            'match_reasons': match['reasons'],
            'available': match['available'],
            'applied': bool(own_application and own_application.status != 'INVITED'),
            'invitation_id': str(own_application.id)
            if own_application and own_application.status == 'INVITED'
            else None,
        }
    if user.role not in {'EMPLOYER', 'ADMIN'}:
        raise HTTPException(403, 'Tài khoản không có quyền truy cập')
    return shift_dict(shift)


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
