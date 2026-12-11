import uuid
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .. import models
from ..core.deps import get_db, require_role
from ..schemas.plans_payments import RevokePaymentInput
from ..services.plans_payments import expire_stale, payment_dict, revoke_payment

router = APIRouter()

PAYMENT_STATUSES = {'PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'}


def _admin_row(db: Session, payment: models.EmployerPayment) -> dict:
    employer = db.query(models.Employer).filter_by(user_id=payment.employer_id).first()
    revoker = db.get(models.User, payment.revoked_by) if payment.revoked_by else None
    return {
        **payment_dict(payment),
        'employer_id': str(payment.employer_id),
        'employer_name': employer.display_name if employer else None,
        'employer_email': employer.user.email if employer else None,
        'revoked_by_username': revoker.username if revoker else None,
        'provider_event_id': payment.provider_event_id,
    }


@router.get('/api/admin/payments')
def admin_payments(
    status: str | None = None,
    employer: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    expire_stale(db)
    query = db.query(models.EmployerPayment)
    if status:
        if status not in PAYMENT_STATUSES:
            raise HTTPException(422, 'Trạng thái không hợp lệ')
        query = query.filter(models.EmployerPayment.status == status)
    if employer and employer.strip():
        term = '%' + employer.strip()[:100] + '%'
        matches = (
            db.query(models.Employer.user_id)
            .join(models.User, models.User.id == models.Employer.user_id)
            .filter(
                or_(
                    models.Employer.company_name.ilike(term),
                    models.User.username.ilike(term),
                    models.User.email.ilike(term),
                )
            )
        )
        query = query.filter(models.EmployerPayment.employer_id.in_(matches))
    if date_from:
        query = query.filter(
            models.EmployerPayment.created_at >= datetime.combine(date_from, datetime.min.time())
        )
    if date_to:
        end = datetime.combine(date_to, datetime.min.time()) + timedelta(days=1)
        query = query.filter(models.EmployerPayment.created_at < end)
    rows = query.order_by(models.EmployerPayment.created_at.desc()).limit(500).all()
    return [_admin_row(db, p) for p in rows]


@router.get('/api/admin/payments/{payment_id}')
def admin_payment(
    payment_id: uuid.UUID,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    expire_stale(db)
    payment = db.query(models.EmployerPayment).filter_by(id=payment_id).first()
    if not payment:
        raise HTTPException(404, 'Không tìm thấy giao dịch')
    return _admin_row(db, payment)


@router.post('/api/admin/payments/{payment_id}/revoke')
def admin_revoke_payment(
    payment_id: uuid.UUID,
    req: RevokePaymentInput,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    result = revoke_payment(db, payment_id, user, req.reason)
    payment = db.query(models.EmployerPayment).filter_by(id=payment_id).one()
    return {**_admin_row(db, payment), 'subscription_changed': result['subscription_changed']}
