import uuid
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import models
from ..core.deps import get_db, require_role, user_or_401
from ..matching import match_student_shift
from ..schemas.shifts import ShiftBulkCreate, ShiftCreate, ShiftStatusUpdate, ShiftUpdate
from ..services.account_data import active_students
from ..services.hiring import (
    has_shift_conflict,
    lock_shift_and_invitations,
    seats_taken,
    taken_shift_hours,
    withdraw_invitations,
)
from ..services.shift_posting import (
    add_shifts,
    notify_new_shifts,
    require_posting_employer,
    reserve_posts,
)
from ..services.shifts import (
    LOCKED_STATUSES,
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
    sort: Literal['start_time', 'rate_desc', 'match'] = 'start_time',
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
        taken = taken_shift_hours(db, user.id)
        student = user.student_profile
        if sort == 'match':
            # The score is computed in Python, so rank every open shift before taking the page.
            items = [
                _student_shift_item(shift, user.id, taken, student)
                for shift in query.limit(MATCH_SORT_CAP).all()
            ]
            items.sort(key=lambda item: -(item.get('match_score') or 0))
            end = None if limit is None else offset + limit
            return items[offset:end]
        query = query.offset(offset)
        if limit is not None:
            query = query.limit(limit)
        return [_student_shift_item(shift, user.id, taken, student) for shift in query.all()]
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


# Open shifts ranked by fit for one request; far above what the platform lists at once.
MATCH_SORT_CAP = 500


def _student_shift_item(
    shift: models.JobShift, student_id: uuid.UUID, taken: list, student: models.Student | None = None
) -> dict:
    application = own_application(shift, student_id)
    fit = match_fields(match_student_shift(student, shift)) if student is not None else {}
    return {
        **shift_dict(shift),
        **fit,
        'application_id': str(application.id) if application else None,
        'application_status': application.status if application else None,
        'shift_conflict': any(
            start < shift.end_time and end > shift.start_time
            for application_id, start, end in taken
            if not application or application_id != application.id
        ),
    }


@router.post('/api/shifts', status_code=201)
def create_shift(req: ShiftCreate, user: models.User = Depends(user_or_401), db: Session = Depends(get_db)):
    require_posting_employer(user)
    reserve_posts(db, user.id, 1)
    shifts = add_shifts(db, user.id, req, [req])
    matched = notify_new_shifts(db, user.employer_profile, shifts)
    db.commit()
    return {**shift_dict(shifts[0]), 'matched_students': matched}


@router.post('/api/shifts/bulk', status_code=201)
def create_shifts(
    req: ShiftBulkCreate, user: models.User = Depends(user_or_401), db: Session = Depends(get_db)
):
    """Post the same shift on several days: all of them or, when anything is wrong, none."""
    require_posting_employer(user)
    reserve_posts(db, user.id, len(req.slots))
    shifts = add_shifts(db, user.id, req, req.slots)
    matched = notify_new_shifts(db, user.employer_profile, shifts)
    db.commit()
    return {'shifts': [shift_dict(shift) for shift in shifts], 'matched_students': matched}


@router.patch('/api/shifts/{shift_id}/status')
def update_shift_status(
    shift_id: uuid.UUID,
    req: ShiftStatusUpdate,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    shift = lock_shift_and_invitations(db, shift_id, user.id)
    if not shift:
        raise HTTPException(404, 'Không tìm thấy ca làm')
    if req.status not in {'OPEN', 'CLOSED'}:
        raise HTTPException(422, 'Trạng thái chỉ có thể là OPEN hoặc CLOSED')
    if req.status == 'OPEN':
        if shift.start_time <= datetime.utcnow():
            raise HTTPException(409, 'Không thể mở lại ca đã bắt đầu')
    if req.status == 'OPEN' and seats_taken(db, shift.id) >= shift.required_workers:
        if shift.status != 'CLOSED':
            raise HTTPException(409, 'Ca đã đủ người')
        shift.status = 'FULL'  # reopened, and everybody who held it still does
    else:
        shift.status = req.status
    if req.status == 'CLOSED':
        withdraw_invitations(db, shift)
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
        'shift_conflict': False,
    }
    if application is None or application.status not in {*LOCKED_STATUSES, 'COMPLETED'}:
        # The employer cannot accept a student who already holds another shift at this time.
        own['shift_conflict'] = has_shift_conflict(db, user.id, shift)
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
