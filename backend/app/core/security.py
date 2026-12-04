import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import Response, status
from fastapi.responses import JSONResponse
from jose import jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from .. import models
from .config import (
    ALGORITHM,
    PASSWORD_POLICY_MESSAGE,
    REFRESH_COOKIE_NAME,
    REFRESH_COOKIE_PATH,
    REFRESH_ROTATION_GRACE_SECONDS,
    SECRET_KEY,
    access_token_minutes,
    is_production_cookie,
    refresh_token_days,
)

pwd_context = CryptContext(schemes=['bcrypt'], deprecated='auto')


def validate_new_password(value: str) -> str:
    """Enforce minimum length and letter+digit mix for newly created passwords."""
    if len(value) < 8 or not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
        raise ValueError(PASSWORD_POLICY_MESSAGE)
    return value


def create_token(user: models.User, expires_delta: timedelta | None = None) -> str:
    """Issue a signed JWT access token bound to the user's current token_version."""
    delta = expires_delta if expires_delta is not None else timedelta(minutes=access_token_minutes())
    expires = datetime.now(UTC) + delta
    token_version = 0 if user.token_version is None else int(user.token_version)
    return jwt.encode(
        {
            'sub': str(user.id),
            'role': user.role,
            'tv': token_version,
            'exp': expires,
            'type': 'access',
        },
        SECRET_KEY,
        algorithm=ALGORITHM,
    )


def decode_access_token(token: str) -> dict:
    """Decode and verify a signed JWT access token."""
    return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])


def hash_refresh_token(raw_token: str) -> str:
    """Return SHA-256 hex digest of an opaque refresh token."""
    return hashlib.sha256(raw_token.encode('utf-8')).hexdigest()


def set_refresh_cookie(response: Response, raw_token: str) -> None:
    """Attach the HttpOnly refresh cookie scoped to /api/auth."""
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        samesite='lax',
        path=REFRESH_COOKIE_PATH,
        max_age=refresh_token_days() * 86400,
        secure=is_production_cookie(),
    )


def clear_refresh_cookie(response: Response) -> None:
    """Expire the refresh cookie on the client."""
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        samesite='lax',
        secure=is_production_cookie(),
    )


def issue_tokens(
    db: Session,
    user: models.User,
    user_agent: str | None = None,
    family_id: uuid.UUID | None = None,
    commit: bool = True,
) -> tuple[str, str, int]:
    """Create an access JWT + rotating refresh token pair and store the refresh hash."""
    now = datetime.utcnow()
    raw_refresh = secrets.token_urlsafe(48)
    ttl_minutes = access_token_minutes()
    db.add(
        models.RefreshToken(
            user_id=user.id,
            token_hash=hash_refresh_token(raw_refresh),
            family_id=family_id or uuid.uuid4(),
            expires_at=now + timedelta(days=refresh_token_days()),
            created_at=now,
            user_agent=user_agent[:500] if user_agent else None,
        )
    )
    if commit:
        db.commit()
    return create_token(user), raw_refresh, ttl_minutes * 60


def revoke_refresh_family(db: Session, family_id: uuid.UUID, now: datetime | None = None) -> None:
    """Revoke every active refresh token belonging to a token family."""
    ts = now or datetime.utcnow()
    db.query(models.RefreshToken).filter(
        models.RefreshToken.family_id == family_id,
        models.RefreshToken.revoked_at.is_(None),
    ).update({'revoked_at': ts}, synchronize_session=False)


def revoke_refresh_tokens_by_hashes(db: Session, token_hashes: list[str]) -> None:
    """Revoke specific presented refresh tokens by their SHA-256 hashes."""
    if not token_hashes:
        return
    now = datetime.utcnow()
    db.query(models.RefreshToken).filter(
        models.RefreshToken.token_hash.in_(token_hashes),
        models.RefreshToken.revoked_at.is_(None),
    ).update({'revoked_at': now}, synchronize_session=False)


def revoke_user_sessions(db: Session, user: models.User) -> None:
    """Increment token_version and revoke all active refresh tokens for a user."""
    now = datetime.utcnow()
    user.token_version = int(user.token_version or 0) + 1
    db.query(models.RefreshToken).filter(
        models.RefreshToken.user_id == user.id,
        models.RefreshToken.revoked_at.is_(None),
    ).update({'revoked_at': now}, synchronize_session=False)


def rotate_refresh_token(
    db: Session,
    raw_token: str,
    user_agent: str | None = None,
) -> tuple[str, str, int] | None:
    """Validate and rotate a refresh token; enforce 60s grace window and reuse revocation."""
    if not raw_token:
        return None
    rt = (
        db.query(models.RefreshToken)
        .filter(models.RefreshToken.token_hash == hash_refresh_token(raw_token))
        .with_for_update()
        .first()
    )
    if not rt or rt.revoked_at is not None:
        return None
    now = datetime.utcnow()
    if rt.expires_at <= now:
        return None
    user = db.query(models.User).filter(models.User.id == rt.user_id).first()
    if not user or not user.is_active or user.deleted_at is not None:
        revoke_refresh_family(db, rt.family_id, now)
        db.commit()
        return None
    if rt.rotated_at is not None:
        if (now - rt.rotated_at) >= timedelta(seconds=REFRESH_ROTATION_GRACE_SECONDS):
            revoke_refresh_family(db, rt.family_id, now)
            db.commit()
            return None
    else:
        rt.rotated_at = now
    tokens = issue_tokens(db, user, user_agent=user_agent, family_id=rt.family_id, commit=False)
    db.commit()
    return tokens


def auth_session_response(
    status_code: int,
    payload: dict,
    raw_refresh: str,
    is_mobile: bool,
) -> JSONResponse:
    """Build auth response putting refresh_token in JSON for mobile or cookie for web."""
    body = dict(payload)
    if is_mobile:
        body['refresh_token'] = raw_refresh
        return JSONResponse(status_code=status_code, content=body)
    resp = JSONResponse(status_code=status_code, content=body)
    set_refresh_cookie(resp, raw_refresh)
    return resp


def unauthorized_refresh_response() -> JSONResponse:
    """Return 401 and clear any refresh cookie when refresh fails."""
    resp = JSONResponse(
        status_code=status.HTTP_401_UNAUTHORIZED,
        content={'detail': 'Phiên đăng nhập đã hết hạn'},
    )
    clear_refresh_cookie(resp)
    return resp
