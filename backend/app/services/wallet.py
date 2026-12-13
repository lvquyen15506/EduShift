"""Employer balance: prepaid credit spent on plans inside EduShift, never paid out as cash.

Every change goes through `change_balance`, which locks the employer row and writes a ledger row, so
the balance always equals the sum of the employer's WalletTransaction amounts.

Lock order everywhere money moves: payment row, then employer row, then subscription row.
"""

import json
import uuid
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .. import models

TOPUP_MIN = 10_000
TOPUP_MAX = 50_000_000
TOPUP_LABEL = 'Nạp số dư'
KIND_LABELS = {
    'TOPUP': 'Nạp tiền',
    'PURCHASE': 'Mua gói',
    'REFUND': 'Hoàn tiền',
    'TOPUP_REVOKE': 'Thu hồi khoản nạp',
    'ADMIN_CREDIT': 'EduShift cộng tiền',
    'ADMIN_DEBIT': 'EduShift trừ tiền',
}


def money(value: int) -> str:
    return f'{value:,}'.replace(',', '.') + ' đ'


def lock_employer(db: Session, employer_id) -> models.Employer:
    employer = (
        db.query(models.Employer).filter_by(user_id=employer_id).with_for_update().populate_existing().first()
    )
    if not employer:
        raise HTTPException(404, 'Không tìm thấy doanh nghiệp')
    return employer


def change_balance(
    db: Session,
    employer_id,
    amount: int,
    kind: str,
    *,
    payment_id=None,
    actor_id=None,
    note: str | None = None,
    short_message: str | None = None,
) -> models.WalletTransaction:
    """Add `amount` (negative to take) and record it. Never lets the balance go below zero."""
    if kind not in KIND_LABELS or amount == 0:
        raise ValueError('invalid balance change')
    employer = lock_employer(db, employer_id)
    after = employer.balance + amount
    if after < 0:
        raise HTTPException(
            409,
            short_message or f'Số dư không đủ: còn {money(employer.balance)}, cần {money(-amount)}.',
        )
    employer.balance = after
    entry = models.WalletTransaction(
        employer_id=employer_id,
        kind=kind,
        amount=amount,
        balance_after=after,
        payment_id=payment_id,
        actor_id=actor_id,
        note=(note or '').strip()[:500] or None,
        created_at=datetime.utcnow(),
    )
    db.add(entry)
    db.flush()
    return entry


def transaction_dict(entry: models.WalletTransaction, actor_username: str | None = None) -> dict:
    return {
        'id': str(entry.id),
        'kind': entry.kind,
        'label': KIND_LABELS.get(entry.kind, entry.kind),
        'amount': entry.amount,
        'balance_after': entry.balance_after,
        'payment_id': str(entry.payment_id) if entry.payment_id else None,
        'note': entry.note,
        'created_at': entry.created_at,
        'actor_username': actor_username,
    }


def history(db: Session, employer_id, limit: int = 100, with_actor: bool = False) -> list[dict]:
    rows = (
        db.query(models.WalletTransaction)
        .filter_by(employer_id=employer_id)
        .order_by(models.WalletTransaction.created_at.desc(), models.WalletTransaction.id)
        .limit(limit)
        .all()
    )
    if not with_actor:
        return [transaction_dict(row) for row in rows]
    actors = {
        user.id: user
        for user in db.query(models.User).filter(
            models.User.id.in_({row.actor_id for row in rows if row.actor_id})
        )
    }
    return [
        transaction_dict(row, actors[row.actor_id].username if row.actor_id in actors else None)
        for row in rows
    ]


def admin_adjust(
    db: Session, employer_id: uuid.UUID, direction: str, amount: int, reason: str, actor: models.User
) -> models.WalletTransaction:
    """Admin credit or debit, with the reason kept on the ledger row and in the audit log."""
    signed = amount if direction == 'CREDIT' else -amount
    entry = change_balance(
        db,
        employer_id,
        signed,
        'ADMIN_CREDIT' if direction == 'CREDIT' else 'ADMIN_DEBIT',
        actor_id=actor.id,
        note=reason,
    )
    db.add(
        models.AdminAudit(
            actor_id=actor.id,
            action='WALLET_ADJUST',
            target_id=str(employer_id),
            detail=json.dumps(
                {'amount': signed, 'reason': reason.strip(), 'balance_after': entry.balance_after},
                ensure_ascii=False,
            ),
        )
    )
    return entry
