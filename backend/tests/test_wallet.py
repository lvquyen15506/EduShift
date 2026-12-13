"""Employer balance: top-up through the gateway, paying for plans from it, admin changes, revenue."""

from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from test_payments_mock import world  # noqa: F401  (shared fixture)

from app.database import SessionLocal
from app.main import app
from app.models import Employer, WalletTransaction


def topup(w, emp, amount, outcome='SUCCESS'):
    order = w.client.post('/api/employer/wallet/topup', headers=emp['headers'], json={'amount': amount})
    assert order.status_code == 201, order.text
    assert order.json()['kind'] == 'TOPUP'
    done = w.complete(emp, order.json()['id'], outcome, 'QR')
    assert done.status_code == 200, done.text
    return order.json()['id']


def wallet(w, emp):
    return w.client.get('/api/employer/wallet', headers=emp['headers']).json()


def buy(w, emp, plan_id=None):
    return w.client.post(
        '/api/employer/checkout/balance', headers=emp['headers'], json={'plan_id': plan_id or w.plan_id}
    )


def ledger_matches_balance(w, emp):
    db = SessionLocal()
    try:
        rows = db.query(WalletTransaction).filter_by(employer_id=emp['id']).all()
        balance = db.query(Employer.balance).filter_by(user_id=emp['id']).scalar()
        return sum(row.amount for row in rows) == balance
    finally:
        db.close()


def test_topup_adds_once_and_failed_topup_adds_nothing(world):  # noqa: F811
    emp = world.make_employer('top')
    assert wallet(world, emp)['balance'] == 0
    pid = topup(world, emp, 100_000)
    # A repeated callback must not add the money twice.
    assert world.complete(emp, pid, 'SUCCESS').json()['status'] == 'SUCCEEDED'
    topup(world, emp, 50_000, 'FAILED')
    data = wallet(world, emp)
    assert data['balance'] == 100_000
    assert [(row['kind'], row['amount'], row['balance_after']) for row in data['transactions']] == [
        ('TOPUP', 100_000, 100_000)
    ]
    detail = world.client.get('/api/employer/payments/' + pid, headers=emp['headers']).json()
    assert detail['kind'] == 'TOPUP' and detail['plan_name'] == 'Nạp số dư'
    assert world.plan_info(emp)['plan']['code'] == 'FREE', 'a top-up must not change the plan'
    assert world.plan_info(emp)['balance'] == 100_000


def test_topup_amount_rules(world):  # noqa: F811
    emp = world.make_employer('rules')
    for amount in (9_000, 10_500, 60_000_000, -10_000):
        bad = world.client.post('/api/employer/wallet/topup', headers=emp['headers'], json={'amount': amount})
        assert bad.status_code == 422, amount


def test_buy_with_balance_grants_plan_and_charges_once(world):  # noqa: F811
    emp = world.make_employer('buy')
    topup(world, emp, 200_000)
    bought = buy(world, emp)
    assert bought.status_code == 201, bought.text
    body = bought.json()
    assert body['payment']['paid_with_balance'] and body['payment']['status'] == 'SUCCEEDED'
    assert body['plan']['plan']['post_limit'] == 3 and body['plan']['balance'] == 80_000
    # Not enough left for a second one: nothing changes.
    again = buy(world, emp)
    assert again.status_code == 409 and 'Số dư không đủ' in again.json()['detail']
    assert wallet(world, emp)['balance'] == 80_000
    assert world.plan_info(emp)['posts_remaining'] == 3
    assert ledger_matches_balance(world, emp)


def test_concurrent_purchases_never_overdraw(world):  # noqa: F811
    emp = world.make_employer('race')
    topup(world, emp, 240_000)  # enough for exactly two 120k plans

    def attempt(_):
        return (
            TestClient(app)
            .post('/api/employer/checkout/balance', headers=emp['headers'], json={'plan_id': world.plan_id})
            .status_code
        )

    with ThreadPoolExecutor(max_workers=5) as pool:
        codes = list(pool.map(attempt, range(5)))
    assert codes.count(201) == 2 and codes.count(409) == 3, codes
    assert wallet(world, emp)['balance'] == 0
    assert world.plan_info(emp)['plan']['post_limit'] == 6
    assert ledger_matches_balance(world, emp)


def test_inactive_or_free_plan_cannot_be_bought_with_balance(world):  # noqa: F811
    emp = world.make_employer('inactive')
    topup(world, emp, 200_000)
    free_id = next(p['id'] for p in world.client.get('/api/plans').json() if p['code'] == 'FREE')
    assert buy(world, emp, free_id).status_code == 404
    world.client.patch(f'/api/admin/plans/{world.plan_id}', headers=world.admin, json={'is_active': False})
    assert buy(world, emp).status_code == 404
    assert wallet(world, emp)['balance'] == 200_000


def test_admin_credit_and_debit_with_reason_and_audit(world):  # noqa: F811
    emp = world.make_employer('adj')
    url = f'/api/admin/employers/{emp["id"]}/wallet/adjust'
    no_reason = world.client.post(
        url, headers=world.admin, json={'direction': 'CREDIT', 'amount': 50_000, 'reason': '  '}
    )
    assert no_reason.status_code == 422
    credit = world.client.post(
        url, headers=world.admin, json={'direction': 'CREDIT', 'amount': 150_000, 'reason': 'Khuyến mãi'}
    )
    assert credit.status_code == 200, credit.text
    assert credit.json()['balance'] == 150_000
    row = credit.json()['transactions'][0]
    assert row['kind'] == 'ADMIN_CREDIT' and row['note'] == 'Khuyến mãi' and row['actor_username']
    too_much = world.client.post(
        url, headers=world.admin, json={'direction': 'DEBIT', 'amount': 200_000, 'reason': 'Nhầm'}
    )
    assert too_much.status_code == 409
    debit = world.client.post(
        url, headers=world.admin, json={'direction': 'DEBIT', 'amount': 50_000, 'reason': 'Cộng nhầm'}
    )
    assert debit.json()['balance'] == 100_000
    employer_view = wallet(world, emp)
    assert [row['kind'] for row in employer_view['transactions']] == ['ADMIN_DEBIT', 'ADMIN_CREDIT']
    assert all(row['actor_username'] is None for row in employer_view['transactions'])
    listing = world.client.get('/api/admin/wallets', headers=world.admin, params={'q': emp['company']}).json()
    assert listing['employers'][0]['balance'] == 100_000 and listing['employers'][0]['total_in'] == 150_000
    # Employers cannot reach the admin tools.
    assert world.client.post(url, headers=emp['headers'], json={}).status_code == 403
    assert world.client.get('/api/admin/wallets', headers=emp['headers']).status_code == 403
    assert ledger_matches_balance(world, emp)


def test_revoking_a_balance_purchase_refunds_and_a_spent_topup_cannot_be_revoked(world):  # noqa: F811
    emp = world.make_employer('rev')
    topup_id = topup(world, emp, 150_000)
    plan_payment = buy(world, emp).json()['payment']['id']
    blocked = world.client.post(
        f'/api/admin/payments/{topup_id}/revoke', headers=world.admin, json={'reason': 'test'}
    )
    assert blocked.status_code == 409 and 'không đủ' in blocked.json()['detail']
    refunded = world.client.post(
        f'/api/admin/payments/{plan_payment}/revoke', headers=world.admin, json={'reason': 'Hoàn tiền'}
    )
    assert refunded.status_code == 200, refunded.text
    assert refunded.json()['subscription_changed'] is True
    assert wallet(world, emp)['balance'] == 150_000
    assert world.plan_info(emp)['plan']['code'] == 'FREE'
    revoked_topup = world.client.post(
        f'/api/admin/payments/{topup_id}/revoke', headers=world.admin, json={'reason': 'Nạp nhầm'}
    )
    assert revoked_topup.status_code == 200, revoked_topup.text
    assert wallet(world, emp)['balance'] == 0
    kinds = [row['kind'] for row in wallet(world, emp)['transactions']]
    assert kinds == ['TOPUP_REVOKE', 'REFUND', 'PURCHASE', 'TOPUP']
    assert ledger_matches_balance(world, emp)


def test_revenue_counts_cash_once_and_balance_spending_apart(world):  # noqa: F811
    before = world.client.get('/api/admin/stats/revenue', headers=world.admin).json()['summary']
    emp = world.make_employer('rev_stats')
    topup(world, emp, 300_000)
    buy(world, emp)
    plan_order = world.order(emp).json()['id']
    world.complete(emp, plan_order, 'SUCCESS', 'CARD')
    world.client.post(
        f'/api/admin/employers/{emp["id"]}/wallet/adjust',
        headers=world.admin,
        json={'direction': 'CREDIT', 'amount': 20_000, 'reason': 'Tặng'},
    )
    stats = world.client.get('/api/admin/stats/revenue', headers=world.admin)
    assert stats.status_code == 200, stats.text
    after = stats.json()['summary']
    assert after['cash_total'] - before['cash_total'] == 300_000 + 120_000
    assert after['topup_total'] - before['topup_total'] == 300_000
    assert after['plan_direct_total'] - before['plan_direct_total'] == 120_000
    assert after['balance_spent_total'] - before['balance_spent_total'] == 120_000
    assert after['admin_credit_total'] - before['admin_credit_total'] == 20_000
    assert after['outstanding_balance'] - before['outstanding_balance'] == 300_000 - 120_000 + 20_000
    assert after['cash_this_month'] - before['cash_this_month'] == 420_000
    body = stats.json()
    assert len(body['days']) == 30 and body['days'][-1]['amount'] >= 420_000
    assert body['months'][-1]['orders'] >= 2 and body['months'][-1]['payers'] >= 1
    methods = {row['method']: row for row in body['methods']}
    assert methods['BALANCE']['amount'] >= 120_000 and methods['CARD']['amount'] >= 120_000
    months = stats.json()['months']
    assert len(months) == 6 and months[-1]['topup'] >= 300_000
    plan_row = next(row for row in stats.json()['plans'] if row['name'].startswith('Gói mock'))
    assert plan_row['count'] >= 2 and plan_row['via_balance'] >= 1
    assert world.client.get('/api/admin/stats/revenue', headers=emp['headers']).status_code == 403
