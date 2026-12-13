import json
import uuid
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models
from ..core import public_cache
from ..core.config import PAYMENT_ORDER_TTL_MINUTES, payment_orders_per_hour, payments_mode
from ..core.deps import get_db, require_role
from ..schemas.plans_payments import CheckoutInput, MockPaymentInput, PlanInput, PlanUpdate, TopupInput
from ..services import wallet
from ..services.payments import InvalidCallback, get_provider
from ..services.plans_payments import (
    buy_with_balance,
    ensure_subscription,
    expire_stale,
    payment_dict,
    plan_dict,
    plan_summary,
    settle_payment,
)

router = APIRouter()


@router.get('/api/employer/plan')
def employer_plan(user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)):
    summary = plan_summary(db, user.id)
    db.commit()
    return summary


@router.get('/api/plans')
def public_plans(db: Session = Depends(get_db)):
    return public_cache.cached(
        ('plans',),
        lambda: [
            plan_dict(p)
            for p in db.query(models.EmployerPlan)
            .filter_by(is_active=True)
            .order_by(models.EmployerPlan.price)
            .all()
        ],
    )


@router.get('/api/payments/config')
def payment_config():
    mode = payments_mode()
    return {
        'available': mode == 'mock',
        'mode': mode,
        'is_mock': mode == 'mock',
        'order_ttl_minutes': PAYMENT_ORDER_TTL_MINUTES,
    }


@router.get('/api/admin/plans')
def admin_plans(user: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)):
    return [plan_dict(p) for p in db.query(models.EmployerPlan).order_by(models.EmployerPlan.price).all()]


@router.post('/api/admin/plans', status_code=201)
def create_plan(
    req: PlanInput, user: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)
):
    if req.code == 'FREE':
        raise HTTPException(409, 'Không thể thay đổi gói Free cố định')
    plan = models.EmployerPlan(**req.model_dump())
    try:
        db.add(plan)
        db.flush()
        db.add(
            models.AdminAudit(
                actor_id=user.id,
                action='PLAN_CREATE',
                target_id=str(plan.id),
                detail=json.dumps(req.model_dump(), ensure_ascii=False),
            )
        )
        db.commit()
        db.refresh(plan)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, 'Mã gói đã tồn tại') from exc
    return plan_dict(plan)


@router.patch('/api/admin/plans/{plan_id}')
def update_plan(
    plan_id: uuid.UUID,
    req: PlanUpdate,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    plan = db.query(models.EmployerPlan).filter_by(id=plan_id).with_for_update().first()
    if not plan:
        raise HTTPException(404, 'Không tìm thấy gói')
    if plan.code == 'FREE':
        raise HTTPException(409, 'Không thể sửa gói Free cố định')
    changes = req.model_dump(exclude_unset=True)
    for key, value in changes.items():
        if value is None:
            raise HTTPException(422, 'Không thể đặt giá trị rỗng')
        setattr(plan, key, value)
    db.add(
        models.AdminAudit(
            actor_id=user.id,
            action='PLAN_UPDATE',
            target_id=str(plan.id),
            detail=json.dumps(changes, ensure_ascii=False),
        )
    )
    db.commit()
    db.refresh(plan)
    return plan_dict(plan)


def _require_provider():
    provider = get_provider()
    if provider is None:
        raise HTTPException(503, 'Thanh toán chưa được cấu hình')
    return provider


def _own_payment(db: Session, payment_id: uuid.UUID, user: models.User) -> models.EmployerPayment:
    payment = db.query(models.EmployerPayment).filter_by(id=payment_id, employer_id=user.id).first()
    if not payment:
        raise HTTPException(404, 'Không tìm thấy giao dịch')
    return payment


def _create_order(db: Session, user: models.User, provider, **fields) -> dict:
    """Open a gateway order for the employer, with the hourly cap shared by plans and top-ups."""
    db.query(models.Employer).filter_by(user_id=user.id).with_for_update().one()
    ensure_subscription(db, user.id)
    now = datetime.utcnow()
    recent = (
        db.query(func.count(models.EmployerPayment.id))
        .filter(
            models.EmployerPayment.employer_id == user.id,
            models.EmployerPayment.provider != 'BALANCE',
            models.EmployerPayment.created_at >= now - timedelta(hours=1),
        )
        .scalar()
    )
    if recent >= payment_orders_per_hour():
        raise HTTPException(429, 'Bạn tạo quá nhiều đơn thanh toán. Vui lòng thử lại sau ít phút.')
    payment = models.EmployerPayment(
        employer_id=user.id,
        status='PENDING',
        provider=provider.name,
        created_at=now,
        expires_at=now + timedelta(minutes=PAYMENT_ORDER_TTL_MINUTES),
        **fields,
    )
    db.add(payment)
    db.flush()
    order = provider.create_order(payment)
    payment.provider_ref = order.provider_ref
    db.commit()
    db.refresh(payment)
    return {
        'id': str(payment.id),
        'kind': payment.kind,
        'order_code': payment.provider_ref,
        'amount': payment.amount,
        'status': payment.status,
        'expires_at': payment.expires_at,
        'checkout_url': order.redirect_url,
    }


@router.post('/api/employer/checkout', status_code=201)
def create_checkout(
    req: CheckoutInput, user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)
):
    provider = _require_provider()
    plan = db.query(models.EmployerPlan).filter_by(id=req.plan_id, is_active=True).first()
    if not plan or plan.code == 'FREE' or not plan.duration_days:
        raise HTTPException(404, 'Gói không còn được bán')
    return _create_order(
        db,
        user,
        provider,
        kind='PLAN',
        plan_id=plan.id,
        amount=plan.price,
        post_limit=plan.post_limit,
        duration_days=plan.duration_days,
        plan_name=plan.name,
    )


@router.post('/api/employer/wallet/topup', status_code=201)
def create_topup(
    req: TopupInput, user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)
):
    provider = _require_provider()
    return _create_order(
        db, user, provider, kind='TOPUP', amount=req.amount, duration_days=0, plan_name=wallet.TOPUP_LABEL
    )


@router.post('/api/employer/checkout/balance', status_code=201)
def checkout_with_balance(
    req: CheckoutInput, user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)
):
    payment = buy_with_balance(db, user.id, req.plan_id)
    return {'payment': payment_dict(payment), 'plan': plan_summary(db, user.id)}


@router.get('/api/employer/wallet')
def employer_wallet(user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)):
    employer = db.query(models.Employer).filter_by(user_id=user.id).one()
    return {
        'balance': employer.balance,
        'topup_min': wallet.TOPUP_MIN,
        'topup_max': wallet.TOPUP_MAX,
        'transactions': wallet.history(db, user.id),
    }


def _process_callback(db: Session, provider, body: bytes, signature: str):
    try:
        event = provider.verify_callback(body, signature)
    except InvalidCallback as exc:
        raise HTTPException(401, str(exc)) from exc
    return settle_payment(db, uuid.UUID(event.payment_id), event.outcome, event.event_id, event.method)


@router.post('/api/payments/mock/{payment_id}/complete')
def mock_complete_payment(
    payment_id: uuid.UUID,
    req: MockPaymentInput,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    """The mock page's buttons. Authenticated as the owner; the callback is signed server-side."""
    provider = _require_provider()
    _own_payment(db, payment_id, user)
    body, signature = provider.build_signed_callback(payment_id, req.outcome, req.method)
    return _process_callback(db, provider, body, signature)


@router.post('/api/payments/webhook')
async def payment_webhook(req: Request, db: Session = Depends(get_db)):
    provider = get_provider()
    if provider is None:
        raise HTTPException(503, 'Webhook chưa được cấu hình')
    return _process_callback(db, provider, await req.body(), req.headers.get('x-edushift-signature', ''))


@router.get('/api/employer/payments')
def employer_payments(user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)):
    expire_stale(db, user.id)
    rows = (
        db.query(models.EmployerPayment)
        .filter_by(employer_id=user.id)
        .order_by(models.EmployerPayment.created_at.desc())
        .all()
    )
    return [payment_dict(p) for p in rows]


@router.get('/api/employer/payments/{payment_id}')
def employer_payment(
    payment_id: uuid.UUID,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    expire_stale(db, user.id)
    return payment_dict(_own_payment(db, payment_id, user))
