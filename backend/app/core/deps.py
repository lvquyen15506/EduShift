import os
import uuid

import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from .security import decode_access_token


def release_connection(db: Session) -> None:
    """End the read-only auth transaction so its pooled connection is returned.

    FastAPI runs a sync dependency and the sync endpoint in separate worker-thread
    acquisitions. Holding a connection in between let requests that had finished auth
    wait for a thread while every thread waited for a connection: under load the API
    deadlocked. Loaded objects stay usable (no expiry); later queries start a new
    transaction.
    """
    expire = db.expire_on_commit
    db.expire_on_commit = False
    try:
        db.commit()
    finally:
        db.expire_on_commit = expire


def current_user(authorization: str | None, db: Session) -> models.User | None:
    if not authorization:
        return None
    try:
        scheme, token = authorization.split(' ', 1)
        if scheme.lower() != 'bearer':
            return None
        payload = decode_access_token(token)
        if payload.get('type') != 'access':
            return None
        token_tv = payload.get('tv')
        if token_tv is None or isinstance(token_tv, bool) or not isinstance(token_tv, int):
            return None
        sub = payload.get('sub')
        if not sub:
            return None
        user_id = uuid.UUID(str(sub))
        user = db.query(models.User).filter(models.User.id == user_id).first()
        if not user or not user.is_active or user.deleted_at is not None:
            return None
        if int(user.token_version) != token_tv:
            return None
        release_connection(db)
        return user
    except (ValueError, TypeError, jwt.PyJWTError):
        return None


def user_or_401(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    user = current_user(authorization, db)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail='Token không hợp lệ hoặc đã hết hạn'
        )
    return user


def require_role(*roles):
    def check(user: models.User = Depends(user_or_401)):
        if user.role not in roles:
            raise HTTPException(403, 'Tài khoản không có quyền truy cập')
        return user

    return check


def get_client_ip(request: Request) -> str:
    """Resolve client IP, using the first X-Forwarded-For entry only when trusted."""
    if os.getenv('TRUST_PROXY_HEADERS', 'false').strip().lower() == 'true':
        forwarded = request.headers.get('x-forwarded-for', '')
        if forwarded:
            first_ip = forwarded.split(',')[0].strip()
            if first_ip:
                return first_ip[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return 'unknown'


__all__ = ['current_user', 'get_client_ip', 'get_db', 'require_role', 'user_or_401']
