from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import models
from .config import auth_rate_limit_settings


def check_auth_rate_limit(
    db: Session,
    identifier_key: str,
    ip: str,
    action: str = 'login',
    check_identifier: bool = True,
) -> None:
    """Raise 429 when recent failures exceed per-identifier or per-IP thresholds."""
    max_fails, max_fails_per_ip, lock_minutes = auth_rate_limit_settings()
    now = datetime.utcnow()
    window_start = now - timedelta(minutes=lock_minutes)
    lock_message = f'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau {lock_minutes} phút.'

    if check_identifier and identifier_key:
        last_success = (
            db.query(func.max(models.LoginAttempt.created_at))
            .filter(
                models.LoginAttempt.action == action,
                models.LoginAttempt.identifier_key == identifier_key,
                models.LoginAttempt.success.is_(True),
                models.LoginAttempt.created_at >= window_start,
            )
            .scalar()
        )
        id_query = db.query(models.LoginAttempt).filter(
            models.LoginAttempt.action == action,
            models.LoginAttempt.identifier_key == identifier_key,
            models.LoginAttempt.success.is_(False),
            models.LoginAttempt.created_at >= window_start,
        )
        if last_success is not None:
            id_query = id_query.filter(models.LoginAttempt.created_at > last_success)
        if id_query.count() >= max_fails:
            raise HTTPException(429, lock_message)

    ip_fails = (
        db.query(models.LoginAttempt)
        .filter(
            models.LoginAttempt.action == action,
            models.LoginAttempt.ip == ip,
            models.LoginAttempt.success.is_(False),
            models.LoginAttempt.created_at >= window_start,
        )
        .count()
    )
    if ip_fails >= max_fails_per_ip:
        raise HTTPException(429, lock_message)


def record_auth_attempt(
    db: Session,
    identifier_key: str,
    ip: str,
    success: bool,
    action: str = 'login',
) -> None:
    """Persist an auth attempt and opportunistically purge rows older than 1 day."""
    now = datetime.utcnow()
    db.query(models.LoginAttempt).filter(models.LoginAttempt.created_at < now - timedelta(days=1)).delete(
        synchronize_session=False
    )
    db.add(
        models.LoginAttempt(
            identifier_key=identifier_key[:255],
            ip=ip[:64],
            action=action,
            success=success,
            created_at=now,
        )
    )
    db.commit()
