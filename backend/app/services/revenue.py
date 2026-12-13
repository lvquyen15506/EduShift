"""Revenue numbers for the admin: money taken, balance spent and the balance still owed.

Cash in is what employers paid through the gateway: top-ups and plans bought directly, succeeded and
not revoked. A plan bought from the balance is not new money, so it is counted as balance spent and
never twice. Admin credits are promotions, reported apart. Months follow the Vietnam calendar.
"""

from collections import defaultdict
from datetime import date, datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import models
from .shifts import VN_UTC_OFFSET


def _month_of(moment: datetime) -> date:
    return (moment + VN_UTC_OFFSET).date().replace(day=1)


def _month_starts(months: int, now: datetime) -> list[date]:
    first = _month_of(now)
    starts = []
    year, month = first.year, first.month
    for _ in range(months):
        starts.append(date(year, month, 1))
        year, month = (year, month - 1) if month > 1 else (year - 1, 12)
    return starts[::-1]


def _change(current: int, previous: int) -> float | None:
    """Percent change from last month; None when there is nothing to compare with."""
    return None if previous == 0 else round((current - previous) * 100 / previous, 1)


def revenue_stats(db: Session, months: int, include_simulated: bool, now: datetime | None = None) -> dict:
    now = now or datetime.utcnow()
    simulated = {
        employer_id
        for (employer_id,) in db.query(models.Employer.user_id).filter(models.Employer.is_simulated.is_(True))
    }

    def keep(employer_id) -> bool:
        return include_simulated or employer_id not in simulated

    starts = _month_starts(months, now)
    buckets = {
        start: {
            'month': start.isoformat()[:7],
            'topup': 0,
            'plan': 0,
            'balance_spent': 0,
            'orders': 0,
            'payers': set(),
        }
        for start in starts
    }
    today = (now + VN_UTC_OFFSET).date()
    days = {today - timedelta(days=offset): 0 for offset in range(29, -1, -1)}
    methods: dict[str, dict] = {}
    this_month, last_month = starts[-1], starts[-2]
    totals = {'topup': 0, 'plan': 0, 'balance_spent': 0}
    month_cash = defaultdict(int)
    orders = 0
    by_plan: dict[str, dict] = {}
    by_employer: dict = defaultdict(int)

    payments = db.query(models.EmployerPayment).filter(
        models.EmployerPayment.status == 'SUCCEEDED', models.EmployerPayment.revoked_at.is_(None)
    )
    for payment in payments:
        if not keep(payment.employer_id):
            continue
        when = payment.confirmed_at or payment.created_at
        month = _month_of(when)
        if payment.provider == 'BALANCE':
            key = 'balance_spent'
        else:
            key = 'topup' if payment.kind == 'TOPUP' else 'plan'
            orders += 1
            month_cash[month] += payment.amount
            by_employer[payment.employer_id] += payment.amount
            day = (when + VN_UTC_OFFSET).date()
            if day in days:
                days[day] += payment.amount
            if month in buckets:
                buckets[month]['orders'] += 1
                buckets[month]['payers'].add(payment.employer_id)
        method = methods.setdefault(
            payment.method or 'OTHER', {'method': payment.method or 'OTHER', 'count': 0, 'amount': 0}
        )
        method['count'] += 1
        method['amount'] += payment.amount
        totals[key] += payment.amount
        if month in buckets:
            buckets[month][key] += payment.amount
        if payment.kind == 'PLAN':
            row = by_plan.setdefault(
                payment.plan_name or 'Gói',
                {'name': payment.plan_name or 'Gói', 'count': 0, 'amount': 0, 'via_balance': 0},
            )
            row['count'] += 1
            row['amount'] += payment.amount
            row['via_balance'] += payment.provider == 'BALANCE'

    adjustments = (
        db.query(
            models.WalletTransaction.employer_id,
            models.WalletTransaction.kind,
            models.WalletTransaction.amount,
        )
        .filter(models.WalletTransaction.kind.in_(('ADMIN_CREDIT', 'ADMIN_DEBIT')))
        .all()
    )
    credited = sum(
        amount for employer_id, kind, amount in adjustments if kind == 'ADMIN_CREDIT' and keep(employer_id)
    )
    debited = -sum(
        amount for employer_id, kind, amount in adjustments if kind == 'ADMIN_DEBIT' and keep(employer_id)
    )

    balances = db.query(models.Employer.user_id, models.Employer.balance).filter(models.Employer.balance > 0)
    outstanding = sum(balance for employer_id, balance in balances if keep(employer_id))

    top_ids = sorted(by_employer, key=by_employer.get, reverse=True)[:5]
    names = {
        employer.user_id: employer
        for employer in db.query(models.Employer).filter(models.Employer.user_id.in_(top_ids))
    }
    cash_total = totals['topup'] + totals['plan']
    pending = (
        db.query(func.count(models.EmployerPayment.id))
        .filter(models.EmployerPayment.status == 'PENDING')
        .scalar()
    )
    return {
        'summary': {
            'cash_total': cash_total,
            'cash_this_month': month_cash[this_month],
            'cash_last_month': month_cash[last_month],
            'change_percent': _change(month_cash[this_month], month_cash[last_month]),
            'topup_total': totals['topup'],
            'plan_direct_total': totals['plan'],
            'balance_spent_total': totals['balance_spent'],
            'outstanding_balance': outstanding,
            'admin_credit_total': credited,
            'admin_debit_total': debited,
            'paid_orders': orders,
            'average_order': round(cash_total / orders) if orders else 0,
            'paying_employers': len(by_employer),
            'pending_orders': pending,
        },
        'months': [
            {
                **{key: value for key, value in bucket.items() if key != 'payers'},
                'payers': len(bucket['payers']),
            }
            for bucket in buckets.values()
        ],
        'days': [{'day': day.isoformat(), 'amount': amount} for day, amount in days.items()],
        'methods': sorted(methods.values(), key=lambda row: row['amount'], reverse=True),
        'plans': sorted(by_plan.values(), key=lambda row: row['amount'], reverse=True),
        'top_employers': [
            {
                'employer_id': str(employer_id),
                'name': names[employer_id].display_name if employer_id in names else '—',
                'amount': by_employer[employer_id],
            }
            for employer_id in top_ids
        ],
        'include_simulated': include_simulated,
        'simulated_employers': len(simulated),
        'all_mock': not db.query(models.EmployerPayment.id)
        .filter(models.EmployerPayment.provider.notin_(('MOCK', 'BALANCE')))
        .first(),
    }
