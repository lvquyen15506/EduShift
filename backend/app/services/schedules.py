import uuid
from datetime import UTC

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .. import models
from ..matching import utc_naive
from ..schemas.schedules import ScheduleInput


def schedule_dict(item: models.Schedule):
    return {
        'id': item.id,
        'title': item.title,
        'type': item.type,
        'source': item.source,
        'application_id': item.application_id,
        'shift_id': item.application.shift_id if item.application else None,
        'start_time': item.start_time.replace(tzinfo=UTC),
        'end_time': item.end_time.replace(tzinfo=UTC),
    }


def schedule_model(item: ScheduleInput, student_id: uuid.UUID):
    start, end = utc_naive(item.start_time), utc_naive(item.end_time)
    if end <= start:
        raise HTTPException(422, 'Giờ kết thúc phải sau giờ bắt đầu')
    return models.Schedule(
        student_id=student_id, title=item.title, type=item.type, start_time=start, end_time=end
    )


def remove_shift_schedule(db: Session, application: models.Application):
    db.query(models.Schedule).filter(models.Schedule.application_id == application.id).delete(
        synchronize_session=False
    )
