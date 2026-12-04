import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models
from ..core.deps import get_db, require_role, user_or_401
from ..schemas.notifications import PushTokenInput

router = APIRouter()


@router.get('/api/notifications')
def notifications(db: Session = Depends(get_db), user: models.User = Depends(user_or_401)):
    query = (
        db.query(models.Notification)
        .filter(models.Notification.user_id == user.id, models.Notification.in_app_enabled.is_(True))
        .order_by(models.Notification.created_at.desc())
        .limit(30)
    )
    return [
        {
            'id': str(n.id),
            'shift_id': str(n.shift_id) if n.shift_id else None,
            'title': n.title,
            'body': n.body,
            'kind': n.kind,
            'is_read': n.is_read,
            'created_at': n.created_at.replace(tzinfo=UTC).isoformat(),
        }
        for n in query.all()
    ]


@router.post('/api/push-tokens', status_code=201)
def register_push_token(
    req: PushTokenInput, user: models.User = Depends(require_role('STUDENT')), db: Session = Depends(get_db)
):
    previous_owner = (
        db.query(models.PushToken)
        .filter(models.PushToken.token == req.token, models.PushToken.user_id != user.id)
        .first()
    )
    if previous_owner:
        db.delete(previous_owner)
        db.flush()
    token = db.query(models.PushToken).filter_by(user_id=user.id).first()
    if token:
        token.token = req.token
        token.platform = req.platform
        token.registered_at = datetime.utcnow()
    else:
        db.add(models.PushToken(user_id=user.id, token=req.token, platform=req.platform))
    db.commit()
    return {'registered': True}


@router.delete('/api/push-tokens', status_code=204)
def remove_push_token(
    req: PushTokenInput, user: models.User = Depends(require_role('STUDENT')), db: Session = Depends(get_db)
):
    db.query(models.PushToken).filter_by(user_id=user.id, token=req.token).delete()
    db.commit()


@router.patch('/api/notifications/read-all')
def read_all_notifications(db: Session = Depends(get_db), user: models.User = Depends(user_or_401)):
    db.query(models.Notification).filter(models.Notification.user_id == user.id).update({'is_read': True})
    db.commit()
    return {'message': 'Đã đánh dấu tất cả đã đọc'}


@router.patch('/api/notifications/{notification_id}/read')
def read_notification(
    notification_id: uuid.UUID, db: Session = Depends(get_db), user: models.User = Depends(user_or_401)
):
    item = (
        db.query(models.Notification)
        .filter(models.Notification.id == notification_id, models.Notification.user_id == user.id)
        .first()
    )
    if not item:
        raise HTTPException(404, 'Không tìm thấy thông báo')
    item.is_read = True
    db.commit()
    return {'id': str(item.id), 'is_read': True}
