import hashlib
import hmac
import json
import secrets
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .. import models
from ..core.config import SECRET_KEY
from ..email_delivery import EmailDeliveryError, send_otp_email


def otp_digest(email: str, purpose: str, code: str) -> str:
    value = f'{purpose}:{email}:{code}'.encode()
    return hmac.new(SECRET_KEY.encode(), value, hashlib.sha256).hexdigest()


def issue_email_otp(db: Session, email: str, purpose: str, payload: dict | None = None) -> None:
    now = datetime.utcnow()
    item = db.query(models.EmailOtp).filter_by(email=email, purpose=purpose).with_for_update().first()
    if item and item.requested_at > now - timedelta(seconds=60):
        raise HTTPException(429, 'Vui lòng chờ 60 giây trước khi gửi lại mã')
    code = f'{secrets.randbelow(1_000_000):06d}'
    if not item:
        item = models.EmailOtp(email=email, purpose=purpose)
        db.add(item)
    item.code_hash = otp_digest(email, purpose, code)
    item.payload = json.dumps(payload, ensure_ascii=False) if payload else None
    item.expires_at = now + timedelta(minutes=10)
    item.requested_at = now
    item.attempts = 0
    db.flush()
    try:
        send_otp_email(email, code, purpose)
    except EmailDeliveryError as exc:
        db.rollback()
        raise HTTPException(503, str(exc)) from exc
    db.commit()


def verified_email_otp(db: Session, email: str, purpose: str, code: str) -> models.EmailOtp:
    item = db.query(models.EmailOtp).filter_by(email=email, purpose=purpose).with_for_update().first()
    if not item:
        raise HTTPException(400, 'Mã OTP không hợp lệ hoặc đã hết hạn')
    if item.expires_at <= datetime.utcnow():
        db.delete(item)
        db.commit()
        raise HTTPException(400, 'Mã OTP không hợp lệ hoặc đã hết hạn')
    if not hmac.compare_digest(item.code_hash, otp_digest(email, purpose, code)):
        item.attempts += 1
        locked = item.attempts >= 5
        if locked:
            db.delete(item)
        db.commit()
        raise HTTPException(429 if locked else 400, 'Mã OTP không hợp lệ hoặc đã hết hạn')
    return item
