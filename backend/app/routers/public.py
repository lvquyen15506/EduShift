from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload

from .. import models
from ..core import public_cache
from ..core.deps import get_db
from ..services.admin import DEFAULT_SYSTEM_SETTINGS

router = APIRouter()


@router.get('/api/health')
async def health():
    return {'status': 'ok', 'service': 'edushift-api'}


@router.get('/api/public/settings')
def public_settings(db: Session = Depends(get_db)):
    return public_cache.cached(('settings',), lambda: _public_settings(db))


def _public_settings(db: Session) -> dict:
    rows = db.query(models.SystemSetting).filter(models.SystemSetting.is_public.is_(True)).all()
    values = {row.key: row.value for row in rows}
    for key, (value, _, _) in DEFAULT_SYSTEM_SETTINGS.items():
        values.setdefault(key, value)
    return values


@router.get('/api/public/shifts')
def public_shifts(
    limit: int = Query(default=6, ge=1, le=24),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    """Return the safe, public subset of currently recruitable shifts."""
    return public_cache.cached(('shifts', limit, offset), lambda: _public_shifts(db, limit, offset))


def _public_shifts(db: Session, limit: int, offset: int) -> dict:
    now = datetime.utcnow()
    query = (
        db.query(models.JobShift)
        .join(models.JobShift.employer)
        .options(joinedload(models.JobShift.employer), joinedload(models.JobShift.applications))
        .filter(
            models.JobShift.status == 'OPEN',
            models.JobShift.start_time > now,
            models.Employer.is_verified.is_(True),
        )
        .order_by(models.JobShift.start_time.asc(), models.JobShift.created_at.desc())
    )
    total = query.count()
    shifts = query.offset(offset).limit(limit).all()
    items = []
    for shift in shifts:
        accepted = sum(1 for application in shift.applications if application.status == 'ACCEPTED')
        remaining = max(shift.required_workers - accepted, 0)
        items.append(
            {
                'id': shift.id,
                'title': shift.title,
                'company_name': shift.employer.company_name,
                'location': shift.location,
                'start_time': shift.start_time.replace(tzinfo=UTC),
                'end_time': shift.end_time.replace(tzinfo=UTC),
                'hourly_rate': shift.hourly_rate,
                'latitude': shift.latitude,
                'longitude': shift.longitude,
                'required_workers': shift.required_workers,
                'remaining_workers': remaining,
            }
        )
    return {'items': items, 'total': total, 'limit': limit, 'offset': offset}
