import uuid
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from .. import models
from ..core.deps import get_db, require_role
from ..schemas.plans_payments import RevokePaymentInput, WalletAdjustInput
from ..services import wallet
from ..services.plans_payments import expire_stale, payment_dict, revoke_payment
from ..services.revenue import revenue_stats

router = APIRouter()

PAYMENT_STATUSES = {'PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'}


def _admin_row(
    db: Session,
    payment: models.EmployerPayment,
    employers: dict | None = None,
    revokers: dict | None = None,
) -> dict:
    """One payment for the admin; pass `employers`/`revokers` (by id) to avoid a query per row."""
    if employers is None:
        employer = db.query(models.Employer).filter_by(user_id=payment.employer_id).first()
    else:
        employer = employers.get(payment.employer_id)
    if revokers is None:
        revoker = db.get(models.User, payment.revoked_by) if payment.revoked_by else None
    else:
        revoker = revokers.get(payment.revoked_by)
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
    kind: str | None = None,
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
    if kind:
        if kind not in {'PLAN', 'TOPUP'}:
            raise HTTPException(422, 'Loại giao dịch không hợp lệ')
        query = query.filter(models.EmployerPayment.kind == kind)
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
    employer_ids = {p.employer_id for p in rows}
    employers = {
        e.user_id: e
        for e in db.query(models.Employer)
        .options(joinedload(models.Employer.user))
        .filter(models.Employer.user_id.in_(employer_ids))
    }
    revoker_ids = {p.revoked_by for p in rows if p.revoked_by}
    revokers = {u.id: u for u in db.query(models.User).filter(models.User.id.in_(revoker_ids))}
    return [_admin_row(db, p, employers, revokers) for p in rows]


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


def _employer_query(db: Session, term: str | None):
    query = db.query(models.Employer).join(models.User, models.User.id == models.Employer.user_id)
    query = query.filter(models.User.deleted_at.is_(None))
    if term and term.strip():
        like = '%' + term.strip()[:100] + '%'
        query = query.filter(
            or_(
                models.Employer.company_name.ilike(like),
                models.User.username.ilike(like),
                models.User.email.ilike(like),
            )
        )
    return query


@router.get('/api/admin/wallets')
def admin_wallets(
    q: str | None = None,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    """Employers with their balance, those holding money first."""
    employers = (
        _employer_query(db, q)
        .order_by(models.Employer.balance.desc(), models.Employer.company_name)
        .limit(300)
        .all()
    )
    ids = [employer.user_id for employer in employers]
    totals = {
        employer_id: (topped, spent)
        for employer_id, topped, spent in db.query(
            models.WalletTransaction.employer_id,
            func.coalesce(
                func.sum(models.WalletTransaction.amount).filter(
                    models.WalletTransaction.kind.in_(('TOPUP', 'ADMIN_CREDIT'))
                ),
                0,
            ),
            func.coalesce(
                func.sum(-models.WalletTransaction.amount).filter(
                    models.WalletTransaction.kind == 'PURCHASE'
                ),
                0,
            ),
        )
        .filter(models.WalletTransaction.employer_id.in_(ids))
        .group_by(models.WalletTransaction.employer_id)
    }
    rows = []
    for employer in employers:
        topped, spent = totals.get(employer.user_id, (0, 0))
        rows.append(
            {
                'employer_id': str(employer.user_id),
                'company_name': employer.company_name,
                'display_name': employer.display_name,
                'username': employer.user.username,
                'email': employer.user.email,
                'is_simulated': employer.is_simulated,
                'balance': employer.balance,
                'total_in': int(topped),
                'total_spent': int(spent),
            }
        )
    return {
        'total_balance': db.query(func.coalesce(func.sum(models.Employer.balance), 0)).scalar(),
        'employers': rows,
    }


def _wallet_detail(db: Session, employer: models.Employer) -> dict:
    return {
        'employer_id': str(employer.user_id),
        'company_name': employer.company_name,
        'display_name': employer.display_name,
        'is_simulated': employer.is_simulated,
        'balance': employer.balance,
        'transactions': wallet.history(db, employer.user_id, limit=200, with_actor=True),
    }


@router.get('/api/admin/employers/{employer_id}/wallet')
def admin_employer_wallet(
    employer_id: uuid.UUID,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    employer = db.query(models.Employer).filter_by(user_id=employer_id).first()
    if not employer:
        raise HTTPException(404, 'Không tìm thấy doanh nghiệp')
    return _wallet_detail(db, employer)


@router.post('/api/admin/employers/{employer_id}/wallet/adjust')
def admin_adjust_wallet(
    employer_id: uuid.UUID,
    req: WalletAdjustInput,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    if len(req.reason.strip()) < 3:
        raise HTTPException(422, 'Vui lòng ghi lý do (ít nhất 3 ký tự)')
    wallet.admin_adjust(db, employer_id, req.direction, req.amount, req.reason, user)
    db.commit()
    employer = db.query(models.Employer).filter_by(user_id=employer_id).one()
    return _wallet_detail(db, employer)


@router.get('/api/admin/stats/revenue')
def admin_revenue(
    months: int = Query(default=6, ge=2, le=24),
    include_simulated: bool = False,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    """Money taken, balance spent and owed, month by month; demo businesses left out unless asked."""
    expire_stale(db)
    return revenue_stats(db, months, include_simulated)
