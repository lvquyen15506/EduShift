import uuid
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert as pg_insert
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


def settle_payment(db: Session, payment_id: uuid.UUID, outcome: str, event_id: str):
    payment = db.query(models.EmployerPayment).filter_by(id=payment_id).with_for_update().first()
    if not payment:
        raise HTTPException(404, 'Không tìm thấy giao dịch')
    if payment.status != 'PENDING':
        return {'id': str(payment.id), 'status': payment.status}
    if outcome == 'SUCCESS':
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
        subscription.purchased_name = payment.plan_name
        subscription.purchased_price = payment.amount
        if not renewing:
            subscription.started_at = datetime.utcnow()
        subscription.expires_at = (
            subscription.expires_at if renewing else subscription.started_at
        ) + timedelta(days=payment.duration_days)
    payment.status = outcome
    payment.provider_event_id = event_id
    payment.confirmed_at = datetime.utcnow()
    db.commit()
    return {'id': str(payment.id), 'status': payment.status}
