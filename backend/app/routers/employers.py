import uuid
from collections import Counter
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from .. import models
from ..core.deps import get_db, require_role
from ..matching import match_student_shift
from ..services.account_data import students_for_matching
from ..services.shifts import LOCKED_STATUSES, shift_dict
from ..services.stats import employer_weekly

router = APIRouter()


@router.get('/api/dashboard')
def dashboard(user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)):
    now = datetime.utcnow()
    shifts = (
        db.query(models.JobShift)
        .filter(models.JobShift.employer_id == user.id)
        .options(joinedload(models.JobShift.applications))
        .order_by(models.JobShift.created_at.desc())
        .limit(6)
        .all()
    )
    all_shifts = db.query(models.JobShift).filter(models.JobShift.employer_id == user.id)
    active_shift = (
        all_shifts.filter(models.JobShift.status == 'OPEN', models.JobShift.end_time > now)
        .order_by(models.JobShift.created_at.desc())
        .first()
    )
    top_candidates = []
    if active_shift:
        students = students_for_matching(db, [active_shift]).all()
        for student in students:
            match = match_student_shift(student, active_shift)
            if match['available']:
                top_candidates.append(
                    {
                        'id': str(student.user_id),
                        'name': student.full_name,
                        'score': match['score'],
                        'university': student.university,
                        'shift_id': str(active_shift.id),
                    }
                )
        top_candidates.sort(key=lambda candidate: candidate['score'], reverse=True)
    total_slots = (
        db.query(func.coalesce(func.sum(func.coalesce(models.JobShift.required_workers, 1)), 0))
        .filter(models.JobShift.employer_id == user.id)
        .scalar()
    )
    accepted = (
        db.query(models.Application)
        .join(models.JobShift)
        .filter(models.JobShift.employer_id == user.id, models.Application.status == 'ACCEPTED')
        .count()
    )
    # A closed shift still takes place when somebody already holds it.
    upcoming_shifts = all_shifts.filter(
        models.JobShift.start_time > now,
        or_(
            models.JobShift.status.in_(('OPEN', 'FULL')),
            models.JobShift.applications.any(models.Application.status.in_(LOCKED_STATUSES)),
        ),
    )
    upcoming = (
        upcoming_shifts.options(joinedload(models.JobShift.applications))
        .order_by(models.JobShift.start_time)
        .limit(5)
        .all()
    )
    days = [now.date() - timedelta(days=offset) for offset in range(6, -1, -1)]
    applied_at = (
        db.query(models.Application.applied_at)
        .join(models.JobShift)
        .filter(
            models.JobShift.employer_id == user.id,
            models.Application.applied_at >= datetime.combine(days[0], datetime.min.time()),
            models.Application.status != 'WITHDRAWN',
        )
        .all()
    )
    applications_by_day = Counter(item.applied_at.date() for item in applied_at)
    return {
        'stats': {
            'open_shifts': all_shifts.filter(models.JobShift.status == 'OPEN').count(),
            'new_applications': db.query(models.Application)
            .join(models.JobShift)
            .filter(models.JobShift.employer_id == user.id, models.Application.status == 'PENDING')
            .count(),
            'upcoming_shifts': upcoming_shifts.count(),
            'fill_rate': round(accepted / total_slots * 100) if total_slots else 0,
        },
        'recent_shifts': [shift_dict(shift) for shift in shifts],
        'top_candidates': top_candidates[:5],
        'activity_7_days': [
            {'date': day.isoformat(), 'applications': applications_by_day[day]} for day in days
        ],
        'upcoming_schedule': [shift_dict(shift) for shift in upcoming],
    }


@router.get('/api/employers/{employer_id}/profile')
def employer_public_profile(
    employer_id: uuid.UUID,
    user: models.User = Depends(require_role('STUDENT')),
    db: Session = Depends(get_db),
):
    employer = db.query(models.Employer).filter(models.Employer.user_id == employer_id).first()
    if not employer:
        raise HTTPException(404, 'Không tìm thấy hồ sơ doanh nghiệp')
    shifts = (
        db.query(models.JobShift)
        .filter(models.JobShift.employer_id == employer_id)
        .order_by(models.JobShift.start_time.desc())
        .all()
    )
    reviews = (
        db.query(models.Review)
        .join(models.Application)
        .join(models.JobShift)
        .filter(models.JobShift.employer_id == employer_id, models.Review.reviewer_role == 'STUDENT')
        .order_by(models.Review.created_at.desc())
        .all()
    )
    following = (
        db.query(models.EmployerFollow).filter_by(student_id=user.id, employer_id=employer_id).first()
        is not None
    )
    open_shifts = [s for s in shifts if s.status == 'OPEN' and s.start_time > datetime.utcnow()]
    return {
        'id': str(employer.user_id),
        'name': employer.display_name,
        'address': employer.address,
        'phone': employer.phone,
        'verified': bool(employer.is_verified and not employer.is_simulated),
        'is_simulated': employer.is_simulated,
        'rating': employer.average_rating,
        'following': following,
        'open_shifts': [
            {
                'id': str(s.id),
                'title': s.title,
                'location': s.location,
                'start_time': s.start_time.replace(tzinfo=UTC).isoformat(),
                'end_time': s.end_time.replace(tzinfo=UTC).isoformat(),
                'hourly_rate': s.hourly_rate,
            }
            for s in sorted(open_shifts, key=lambda item: item.start_time)
        ],
        'history': [
            {
                'id': str(s.id),
                'title': s.title,
                'location': s.location,
                'status': s.status,
                'start_time': s.start_time.replace(tzinfo=UTC).isoformat(),
            }
            for s in shifts
        ],
        'reviews': [
            {
                'rating': r.rating,
                'comment': r.comment,
                'created_at': r.created_at.replace(tzinfo=UTC).isoformat(),
            }
            for r in reviews
        ],
    }


@router.put('/api/employers/{employer_id}/follow')
def follow_employer(
    employer_id: uuid.UUID,
    user: models.User = Depends(require_role('STUDENT')),
    db: Session = Depends(get_db),
):
    employer = (
        db.query(models.Employer)
        .join(models.User, models.User.id == models.Employer.user_id)
        .filter(
            models.Employer.user_id == employer_id,
            models.User.is_active.is_(True),
            models.User.deleted_at.is_(None),
        )
        .first()
    )
    if not employer:
        raise HTTPException(404, 'Không tìm thấy doanh nghiệp')
    if not db.query(models.EmployerFollow).filter_by(student_id=user.id, employer_id=employer_id).first():
        db.add(models.EmployerFollow(student_id=user.id, employer_id=employer_id))
        db.commit()
    return {'following': True}


@router.delete('/api/employers/{employer_id}/follow')
def unfollow_employer(
    employer_id: uuid.UUID,
    user: models.User = Depends(require_role('STUDENT')),
    db: Session = Depends(get_db),
):
    db.query(models.EmployerFollow).filter_by(student_id=user.id, employer_id=employer_id).delete()
    db.commit()
    return {'following': False}


@router.get('/api/employer/stats/weekly')
def employer_weekly_stats(
    weeks: int = Query(default=8, ge=2, le=26),
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    """The signed-in employer's seats filled per week and hiring funnel."""
    return employer_weekly(db, user.id, weeks)
