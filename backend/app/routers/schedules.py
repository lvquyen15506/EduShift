import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models
from ..core.deps import get_db, require_role
from ..schemas.schedules import ScheduleImport, ScheduleInput, SchoolSyncRequest
from ..school_calendar import SchoolCalendarError, fetch_school_calendar
from ..services.schedules import schedule_dict, schedule_model

router = APIRouter()


@router.get('/api/schedules')
def list_schedules(user: models.User = Depends(require_role('STUDENT')), db: Session = Depends(get_db)):
    items = (
        db.query(models.Schedule)
        .filter(models.Schedule.student_id == user.id)
        .order_by(models.Schedule.start_time)
        .all()
    )
    return [schedule_dict(item) for item in items]


@router.post('/api/schedules', status_code=201)
def add_schedule(
    req: ScheduleInput, user: models.User = Depends(require_role('STUDENT')), db: Session = Depends(get_db)
):
    item = schedule_model(req, user.id)
    db.add(item)
    db.commit()
    db.refresh(item)
    return schedule_dict(item)


@router.post('/api/schedules/import')
def import_schedules(
    req: ScheduleImport, user: models.User = Depends(require_role('STUDENT')), db: Session = Depends(get_db)
):
    items = [schedule_model(item, user.id) for item in req.items]
    current = db.query(models.Schedule).filter(models.Schedule.student_id == user.id).all()
    work = [item for item in current if item.source == 'SHIFT']
    for item in items:
        if item.type in {'STUDY', 'BUSY'} and any(
            shift.start_time < item.end_time and shift.end_time > item.start_time for shift in work
        ):
            raise HTTPException(409, 'Lịch nhập trùng với ca làm đã nhận')
    retained = work if req.replace else current
    known = {(item.title, item.type, item.start_time, item.end_time) for item in retained}
    unique = []
    for item in items:
        key = (item.title, item.type, item.start_time, item.end_time)
        if key not in known:
            known.add(key)
            unique.append(item)
    if req.replace:
        db.query(models.Schedule).filter(
            models.Schedule.student_id == user.id, models.Schedule.source != 'SHIFT'
        ).delete(synchronize_session=False)
    db.add_all(unique)
    db.commit()
    return {'imported': len(unique), 'skipped': len(items) - len(unique), 'replaced': req.replace}


@router.post('/api/schedules/sync-school')
def sync_school_schedules(
    req: SchoolSyncRequest,
    user: models.User = Depends(require_role('STUDENT')),
    db: Session = Depends(get_db),
):
    try:
        events = fetch_school_calendar(req.username, req.password)
    except SchoolCalendarError as exc:
        raise HTTPException(502, str(exc)) from exc
    if not events:
        raise HTTPException(422, 'Không tìm thấy lịch học hợp lệ từ cổng trường')
    db.query(models.Schedule).filter(
        models.Schedule.student_id == user.id, models.Schedule.source == 'SCHOOL'
    ).delete(synchronize_session=False)
    db.add_all(
        models.Schedule(
            student_id=user.id,
            title=event['title'],
            type='STUDY',
            source='SCHOOL',
            start_time=event['start_time'],
            end_time=event['end_time'],
        )
        for event in events
    )
    db.commit()
    return {'synced': len(events)}


@router.delete('/api/schedules/{schedule_id}', status_code=204)
def delete_schedule(
    schedule_id: uuid.UUID,
    user: models.User = Depends(require_role('STUDENT')),
    db: Session = Depends(get_db),
):
    item = (
        db.query(models.Schedule)
        .filter(models.Schedule.id == schedule_id, models.Schedule.student_id == user.id)
        .first()
    )
    if not item:
        raise HTTPException(404, 'Không tìm thấy lịch')
    if item.source == 'SHIFT':
        raise HTTPException(409, 'Ca đã nhận không thể xóa khỏi lịch')
    db.delete(item)
    db.commit()
