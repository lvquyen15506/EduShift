import json
import uuid
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models


def ensure_subscription(db: Session, employer_id, lock: bool = False) -> models.EmployerSubscription:
    """Return the employer's subscription, creating the Free one on first use.

    Shifts posted before plans existed count toward the Free quota. The insert
    ignores conflicts so concurrent first requests cannot fail with a duplicate key.
    """

    def current():
        query = db.query(models.EmployerSubscription).filter(
            models.EmployerSubscription.employer_id == employer_id
        )
        return (query.with_for_update() if lock else query).populate_existing().first()

    subscription = current()
    if subscription:
        return subscription
    free_plan = db.query(models.EmployerPlan).filter(models.EmployerPlan.code == 'FREE').first()
    if not free_plan:
        raise HTTPException(503, 'Chưa cấu hình gói đăng ca miễn phí')
    used = (
        db.query(func.count(models.JobShift.id)).filter(models.JobShift.employer_id == employer_id).scalar()
        or 0
    )
    db.execute(
        pg_insert(models.EmployerSubscription)
        .values(
            employer_id=employer_id,
            plan_id=free_plan.id,
            posts_used=used,
            free_posts_used=used,
            started_at=datetime.utcnow(),
        )
        .on_conflict_do_nothing(index_elements=['employer_id'])
    )
    return current()


def plan_summary(db: Session, employer_id) -> dict:
    """The plan an employer is on now, with posts used and left (None when unlimited)."""
    subscription = ensure_subscription(db, employer_id)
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


def plan_dict(plan: models.EmployerPlan):
    return {
        'id': str(plan.id),
        'code': plan.code,
        'name': plan.name,
        'post_limit': plan.post_limit,
        'price': plan.price,
        'duration_days': plan.duration_days,
        'description': plan.description,
        'is_active': plan.is_active,
    }


OUTCOME_STATUS = {'SUCCESS': 'SUCCEEDED', 'FAILED': 'FAILED', 'CANCELLED': 'CANCELLED'}
EXPIRED_MESSAGE = 'Đơn thanh toán đã hết hạn. Vui lòng tạo đơn mới.'


def payment_dict(p: models.EmployerPayment) -> dict:
    return {
        'id': str(p.id),
        'order_code': p.provider_ref,
        'provider': p.provider,
        'is_mock': p.provider == 'MOCK',
        'plan_name': p.plan_name,
        'amount': p.amount,
        'post_limit': p.post_limit,
        'duration_days': p.duration_days,
        'status': p.status,
        'method': p.method,
        'created_at': p.created_at,
        'expires_at': p.expires_at,
        'confirmed_at': p.confirmed_at,
        'revoked_at': p.revoked_at,
        'revoke_reason': p.revoke_reason,
    }


def expire_stale(db: Session, employer_id=None) -> int:
    """Lazy expiry: mark PENDING orders past their deadline as EXPIRED."""
    query = db.query(models.EmployerPayment).filter(
        models.EmployerPayment.status == 'PENDING',
        models.EmployerPayment.expires_at <= datetime.utcnow(),
    )
    if employer_id is not None:
        query = query.filter(models.EmployerPayment.employer_id == employer_id)
    count = query.update({'status': 'EXPIRED'}, synchronize_session=False)
    if count:
        db.commit()
    return count


def _grant_plan(db: Session, payment: models.EmployerPayment) -> None:
    subscription = (
        db.query(models.EmployerSubscription)
        .filter_by(employer_id=payment.employer_id)
        .with_for_update()
        .first()
    )
    if not subscription:
        raise HTTPException(409, 'Không tìm thấy thuê bao doanh nghiệp')
    renewing = (
        subscription.plan_id == payment.plan_id
        and subscription.expires_at is not None
        and subscription.expires_at > datetime.utcnow()
    )
    subscription.plan_id = payment.plan_id
    if renewing:
        subscription.purchased_post_limit = (subscription.purchased_post_limit or 0) + (
            payment.post_limit or 0
        )
    else:
        subscription.posts_used = 0
        subscription.purchased_post_limit = payment.post_limit
        subscription.started_at = datetime.utcnow()
    subscription.purchased_name = payment.plan_name
    subscription.purchased_price = payment.amount
    subscription.expires_at = (subscription.expires_at if renewing else subscription.started_at) + timedelta(
        days=payment.duration_days
    )


def settle_payment(
    db: Session, payment_id: uuid.UUID, outcome: str, event_id: str, method: str | None = None
):
    """Apply a provider outcome once. Terminal payments never change; repeats return the state."""
    payment = db.query(models.EmployerPayment).filter_by(id=payment_id).with_for_update().first()
    if not payment:
        raise HTTPException(404, 'Không tìm thấy giao dịch')
    if payment.status == 'PENDING' and payment.expires_at and payment.expires_at <= datetime.utcnow():
        payment.status = 'EXPIRED'
        db.commit()
    if payment.status == 'EXPIRED':
        raise HTTPException(409, EXPIRED_MESSAGE)
    if payment.status != 'PENDING':
        return {'id': str(payment.id), 'status': payment.status}
    status = OUTCOME_STATUS[outcome]
    if status == 'SUCCEEDED':
        _grant_plan(db, payment)
    payment.status = status
    payment.provider_event_id = event_id
    payment.method = method or payment.method
    payment.confirmed_at = datetime.utcnow()
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, 'Mã sự kiện thanh toán đã được dùng') from exc
    return {'id': str(payment.id), 'status': payment.status}


def revoke_payment(db: Session, payment_id: uuid.UUID, actor: models.User, reason: str) -> dict:
    """Admin: undo the plan granted by a SUCCEEDED payment, recording who and when."""
    payment = db.query(models.EmployerPayment).filter_by(id=payment_id).with_for_update().first()
    if not payment:
        raise HTTPException(404, 'Không tìm thấy giao dịch')
    if payment.status != 'SUCCEEDED':
        raise HTTPException(409, 'Chỉ thu hồi được giao dịch đã thanh toán thành công')
    if payment.revoked_at is not None:
        raise HTTPException(409, 'Giao dịch này đã được thu hồi')
    subscription = (
        db.query(models.EmployerSubscription)
        .filter_by(employer_id=payment.employer_id)
        .with_for_update()
        .first()
    )
    now = datetime.utcnow()
    changed = bool(
        subscription
        and subscription.plan_id == payment.plan_id
        and subscription.expires_at is not None
        and subscription.expires_at > now
    )
    if changed:
        remaining_limit = (subscription.purchased_post_limit or 0) - (payment.post_limit or 0)
        new_expiry = subscription.expires_at - timedelta(days=payment.duration_days)
        if remaining_limit <= 0 or new_expiry <= now:
            free_plan = db.query(models.EmployerPlan).filter_by(code='FREE').one()
            subscription.plan_id = free_plan.id
            subscription.posts_used = subscription.free_posts_used
            subscription.purchased_post_limit = None
            subscription.purchased_name = None
            subscription.purchased_price = None
            subscription.expires_at = None
        else:
            subscription.purchased_post_limit = remaining_limit
            subscription.expires_at = new_expiry
    payment.revoked_at = now
    payment.revoked_by = actor.id
    payment.revoke_reason = reason.strip() or None
    db.add(
        models.AdminAudit(
            actor_id=actor.id,
            action='PAYMENT_REVOKE',
            target_id=str(payment.id),
            detail=json.dumps(
                {'reason': payment.revoke_reason, 'subscription_changed': changed}, ensure_ascii=False
            ),
        )
    )
    db.commit()
    return {**payment_dict(payment), 'subscription_changed': changed}
