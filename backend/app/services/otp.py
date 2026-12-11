import hashlib
import hmac
import json
import logging
import secrets
from datetime import datetime, timedelta

from fastapi import BackgroundTasks, HTTPException
from sqlalchemy.orm import Session

from .. import models
from ..core.config import SECRET_KEY
from ..database import SessionLocal
from ..email_delivery import EmailDeliveryError, send_otp_email

logger = logging.getLogger(__name__)
RESEND_WAIT = timedelta(seconds=60)


def otp_digest(email: str, purpose: str, code: str) -> str:
    value = f'{purpose}:{email}:{code}'.encode()
    return hmac.new(SECRET_KEY.encode(), value, hashlib.sha256).hexdigest()


def _deliver(email: str, purpose: str, code: str, code_hash: str) -> None:
    """Runs after the response. When the email cannot be sent, the user may ask again at once."""
    for attempt in (1, 2):
        try:
            send_otp_email(email, code, purpose)
            return
        except EmailDeliveryError:
            logger.exception('OTP email for %s failed (attempt %d)', purpose, attempt)
    with SessionLocal() as db:
        # Only this code: a newer one may have been requested meanwhile.
        db.query(models.EmailOtp).filter_by(email=email, purpose=purpose, code_hash=code_hash).update(
            {'requested_at': datetime.utcnow() - RESEND_WAIT}
        )
        db.commit()


def issue_email_otp(
    db: Session, background: BackgroundTasks, email: str, purpose: str, payload: dict | None = None
) -> None:
    """Store a new code and send it after the response: SMTP takes seconds."""
    now = datetime.utcnow()
    item = db.query(models.EmailOtp).filter_by(email=email, purpose=purpose).with_for_update().first()
    if item and item.requested_at > now - RESEND_WAIT:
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
    code_hash = item.code_hash
    db.commit()
    background.add_task(_deliver, email, purpose, code, code_hash)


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
