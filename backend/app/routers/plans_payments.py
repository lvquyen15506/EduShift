import hashlib
import hmac
import json
import os
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models
from ..core.deps import get_db, require_role
from ..schemas.plans_payments import (
    CheckoutInput,
    PaymentWebhookInput,
    PlanInput,
    PlanUpdate,
    SandboxPaymentInput,
)
from ..services.plans_payments import ensure_subscription, plan_dict, settle_payment

router = APIRouter()


@router.get('/api/employer/plan')
def employer_plan(user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)):
    subscription = ensure_subscription(db, user.id)
    db.commit()
    plan = db.query(models.EmployerPlan).filter(models.EmployerPlan.id == subscription.plan_id).first()
    expired = subscription.expires_at is not None and subscription.expires_at <= datetime.utcnow()
    if expired:
        plan = db.query(models.EmployerPlan).filter_by(code='FREE').one()
    used = subscription.free_posts_used if expired else subscription.posts_used
    limit = subscription.purchased_post_limit if plan.code != 'FREE' else plan.post_limit
    remaining = None if limit is None else max(limit - used, 0)
    return {
        'plan': {
            'code': plan.code,
            'name': subscription.purchased_name
            if plan.code != 'FREE' and subscription.purchased_name
            else plan.name,
            'post_limit': limit,
            'price': subscription.purchased_price
            if plan.code != 'FREE' and subscription.purchased_price is not None
            else plan.price,
            'is_active': plan.is_active,
        },
        'posts_used': used,
        'posts_remaining': remaining,
        'free_posts_used': subscription.free_posts_used,
        'expires_at': None if expired else subscription.expires_at,
    }


@router.get('/api/plans')
def public_plans(db: Session = Depends(get_db)):
    return [
        plan_dict(p)
        for p in db.query(models.EmployerPlan)
        .filter_by(is_active=True)
        .order_by(models.EmployerPlan.price)
        .all()
    ]


@router.get('/api/payments/config')
def payment_config():
    return {
        'available': os.getenv('PAYMENTS_MODE', 'disabled') == 'sandbox',
        'mode': os.getenv('PAYMENTS_MODE', 'disabled'),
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


@router.post('/api/employer/checkout', status_code=201)
def create_checkout(
    req: CheckoutInput, user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)
):
    if os.getenv('PAYMENTS_MODE', 'disabled') != 'sandbox':
        raise HTTPException(503, 'Thanh toán chưa được cấu hình')
    plan = db.query(models.EmployerPlan).filter_by(id=req.plan_id, is_active=True).first()
    if not plan or plan.code == 'FREE' or not plan.duration_days:
        raise HTTPException(404, 'Gói không còn được bán')
    db.query(models.Employer).filter_by(user_id=user.id).with_for_update().one()
    ensure_subscription(db, user.id)
    payment = models.EmployerPayment(
        employer_id=user.id,
        plan_id=plan.id,
        amount=plan.price,
        post_limit=plan.post_limit,
        duration_days=plan.duration_days,
        plan_name=plan.name,
        status='PENDING',
    )
    db.add(payment)
    db.commit()
    db.refresh(payment)
    return {
        'id': str(payment.id),
        'amount': payment.amount,
        'status': payment.status,
        'checkout_url': '/checkout/' + str(payment.id),
    }


@router.post('/api/payments/sandbox/{payment_id}')
def sandbox_payment(
    payment_id: uuid.UUID,
    req: SandboxPaymentInput,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    if os.getenv('PAYMENTS_MODE', 'disabled') != 'sandbox':
        raise HTTPException(404, 'Sandbox không bật')
    payment = db.query(models.EmployerPayment).filter_by(id=payment_id, employer_id=user.id).first()
    if not payment:
        raise HTTPException(404, 'Không tìm thấy giao dịch')
    return settle_payment(db, payment_id, req.outcome, 'sandbox:' + str(payment_id))


@router.post('/api/payments/webhook')
async def payment_webhook(req: Request, db: Session = Depends(get_db)):
    secret = os.getenv('PAYMENT_WEBHOOK_SECRET', '')
    if os.getenv('PAYMENTS_MODE', 'disabled') != 'sandbox' or not secret:
        raise HTTPException(503, 'Webhook chưa được cấu hình')
    body = await req.body()
    supplied = req.headers.get('x-edushift-signature', '')
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(supplied, expected):
        raise HTTPException(401, 'Chữ ký không hợp lệ')
    event = PaymentWebhookInput.model_validate_json(body)
    return settle_payment(db, event.payment_id, event.outcome, event.event_id)


@router.get('/api/employer/payments')
def employer_payments(user: models.User = Depends(require_role('EMPLOYER')), db: Session = Depends(get_db)):
    rows = (
        db.query(models.EmployerPayment)
        .filter_by(employer_id=user.id)
        .order_by(models.EmployerPayment.created_at.desc())
        .all()
    )
    return [
        {
            'id': str(p.id),
            'plan_name': p.plan_name,
            'amount': p.amount,
            'post_limit': p.post_limit,
            'duration_days': p.duration_days,
            'status': p.status,
            'created_at': p.created_at,
        }
        for p in rows
    ]


@router.get('/api/employer/payments/{payment_id}')
def employer_payment(
    payment_id: uuid.UUID,
    user: models.User = Depends(require_role('EMPLOYER')),
    db: Session = Depends(get_db),
):
    p = db.query(models.EmployerPayment).filter_by(id=payment_id, employer_id=user.id).first()
    if not p:
        raise HTTPException(404, 'Không tìm thấy giao dịch')
    return {
        'id': str(p.id),
        'plan_name': p.plan_name,
        'amount': p.amount,
        'post_limit': p.post_limit,
        'duration_days': p.duration_days,
        'status': p.status,
        'created_at': p.created_at,
    }
