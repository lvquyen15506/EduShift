import uuid
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import models
from ..core.deps import get_db, require_role
from ..matching import match_student_shift
from ..schemas.profile import LocationUpdate
from ..services.shifts import LOCKED_STATUSES, shift_dict, utc_aware, vn_day_start_utc

VN_OFFSET = timedelta(hours=7)

router = APIRouter()


def _week_counts(schedules) -> dict:
    """How many study, busy and free entries fall in the current Vietnam week (Monday to Sunday)."""
    today = (datetime.utcnow() + VN_OFFSET).date()
    start = vn_day_start_utc(today - timedelta(days=today.weekday()))
    end = start + timedelta(days=7)
    counts = {'study': 0, 'busy': 0, 'free': 0}
    names = {'STUDY': 'study', 'BUSY': 'busy', 'FREE': 'free'}
    for item in schedules:
        if item.type in names and item.start_time < end and item.end_time > start:
            counts[names[item.type]] += 1
    return counts


@router.get('/api/student/dashboard')
def student_dashboard(user: models.User = Depends(require_role('STUDENT')), db: Session = Depends(get_db)):
    shifts = (
        db.query(models.JobShift)
        .filter(models.JobShift.status == 'OPEN', models.JobShift.start_time > datetime.utcnow())
        .options(selectinload(models.JobShift.applications), joinedload(models.JobShift.employer))
        .order_by(models.JobShift.start_time)
        .limit(500)
        .all()
    )
    applications = db.query(models.Application).filter(models.Application.student_id == user.id)
    recommendations = []
    for shift in shifts:
        match = match_student_shift(user.student_profile, shift)
        if match['score'] > 0:
            recommendations.append(
                {**shift_dict(shift), 'match_score': match['score'], 'match_reasons': match['reasons']}
            )
    recommendations.sort(key=lambda s: s['match_score'], reverse=True)
    return {
        'stats': {
            # Open shifts that do not clash with the student's own timetable.
            'available_shifts': len(recommendations),
            'schedule_declared': bool(user.student_profile.schedules),
            'week': _week_counts(user.student_profile.schedules),
            'pending_applications': applications.filter(models.Application.status == 'PENDING').count(),
            'accepted_applications': applications.filter(
                models.Application.status.in_(LOCKED_STATUSES)
            ).count(),
        },
        'recommended_shifts': recommendations[:6],
    }


@router.get('/api/student/applications')
def student_applications(user: models.User = Depends(require_role('STUDENT')), db: Session = Depends(get_db)):
    applications = (
        db.query(models.Application)
        .filter(models.Application.student_id == user.id)
        .options(joinedload(models.Application.shift).joinedload(models.JobShift.employer))
        .order_by(models.Application.applied_at.desc())
        .all()
    )
    reviewed_ids = {
        row.application_id
        for row in db.query(models.Review.application_id).filter(
            models.Review.reviewer_role == 'STUDENT',
            models.Review.application_id.in_([a.id for a in applications]),
        )
    }
    return [
        {
            'id': str(a.id),
            'shift_id': str(a.shift_id),
            'title': a.shift.title,
            'company_id': str(a.shift.employer_id),
            'company_name': a.shift.employer.display_name,
            'location': a.shift.location,
            'hourly_rate': a.shift.hourly_rate,
            'start_time': utc_aware(a.shift.start_time).isoformat(),
            'end_time': utc_aware(a.shift.end_time).isoformat(),
            'shift_status': a.shift.status,
            'status': a.status,
            'match_score': a.match_score,
            'applied_at': utc_aware(a.applied_at).isoformat(),
            'checked_in_at': utc_aware(a.checked_in_at),
            'checked_out_at': utc_aware(a.checked_out_at),
            'completed_at': utc_aware(a.completed_at),
            'cancellation_reason': a.cancellation_reason,
            'cancellation_requested_by': a.cancellation_requested_by,
            'reviewed': a.id in reviewed_ids,
        }
        for a in applications
    ]


@router.get('/api/students/{student_id}/profile')
def student_public_profile(
    student_id: uuid.UUID,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    student = db.query(models.Student).filter(models.Student.user_id == student_id).first()
    if not student:
        raise HTTPException(404, 'Không tìm thấy hồ sơ sinh viên')
    applications = (
        db.query(models.Application)
        .options(joinedload(models.Application.shift).joinedload(models.JobShift.employer))
        .filter(models.Application.student_id == student_id, models.Application.status != 'WITHDRAWN')
        .order_by(models.Application.applied_at.desc())
        .all()
    )
    reviews = (
        db.query(models.Review)
        .join(models.Application)
        .filter(models.Application.student_id == student_id, models.Review.reviewer_role == 'EMPLOYER')
        .order_by(models.Review.created_at.desc())
        .all()
    )
    return {
        'id': str(student.user_id),
        'name': student.full_name,
        'university': student.university,
        'major': student.major,
        'skills': [x.strip() for x in (student.skills or '').split(',') if x.strip()],
        'rating': student.average_rating,
        'history': [
            {
                'id': str(a.id),
                'shift_id': str(a.shift_id),
                'title': a.shift.title,
                'company_name': a.shift.employer.display_name,
                'status': a.status,
                'start_time': utc_aware(a.shift.start_time).isoformat(),
            }
            for a in applications
        ],
        'reviews': [
            {
                'rating': r.rating,
                'comment': r.comment,
                'created_at': r.created_at.isoformat(),
                'shift_title': next((a.shift.title for a in applications if a.id == r.application_id), ''),
            }
            for r in reviews
        ],
    }


@router.get('/api/student/followed-employers')
def followed_employers(user: models.User = Depends(require_role('STUDENT')), db: Session = Depends(get_db)):
    rows = (
        db.query(models.EmployerFollow, models.Employer)
        .join(models.Employer, models.Employer.user_id == models.EmployerFollow.employer_id)
        .filter(models.EmployerFollow.student_id == user.id)
        .order_by(models.EmployerFollow.created_at.desc())
        .all()
    )
    return [
        {'id': str(employer.user_id), 'name': employer.display_name, 'rating': employer.average_rating}
        for _, employer in rows
    ]


@router.put('/api/student/location')
def update_student_location(
    req: LocationUpdate, user: models.User = Depends(require_role('STUDENT')), db: Session = Depends(get_db)
):
    user.student_profile.latitude = req.latitude
    user.student_profile.longitude = req.longitude
    db.commit()
    return {'latitude': req.latitude, 'longitude': req.longitude}
