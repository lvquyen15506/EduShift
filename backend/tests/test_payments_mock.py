import json
import uuid
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.config import payments_mode, validate_payments_config
from app.core.security import create_token
from app.database import SessionLocal
from app.main import app
from app.models import (
    AdminAudit,
    Employer,
    EmployerPayment,
    EmployerPlan,
    EmployerSubscription,
    User,
)
from app.services.payments import MockProvider

SECRET = 'test-webhook-secret-' + 'x' * 16


@pytest.fixture
def world(monkeypatch, verified_register):
    monkeypatch.setenv('PAYMENTS_MODE', 'mock')
    monkeypatch.setenv('PAYMENT_WEBHOOK_SECRET', SECRET)
    monkeypatch.delenv('PAYMENT_ORDERS_PER_HOUR', raising=False)
    client = TestClient(app)
    db = SessionLocal()
    marker = uuid.uuid4().hex[:10]
    admin = User(
        username='padmin_' + marker,
        email='padmin_' + marker + '@example.com',
        password_hash='unused',
        role='ADMIN',
    )
    plan = EmployerPlan(
        code='MOCK_' + marker.upper(),
        name='Gói mock ' + marker,
        post_limit=3,
        price=120000,
        duration_days=30,
        description='',
    )
    db.add_all([admin, plan])
    db.commit()
    employers = []

    def make_employer(label):
        reg = verified_register(
            client,
            {
                'role': 'EMPLOYER',
                'username': f'{label}_{marker}',
                'company_name': f'Cty {label} {marker}',
                'password': 'TestPass123!',
            },
        )
        assert reg.status_code == 201, reg.text
        employers.append(reg.json()['user_id'])
        db.query(Employer).filter_by(user_id=reg.json()['user_id']).update({'is_verified': True})
        db.commit()
        return {
            'id': reg.json()['user_id'],
            'headers': {'Authorization': 'Bearer ' + reg.json()['access_token']},
            'company': f'Cty {label} {marker}',
        }

    class World:
        pass

    w = World()
    w.client, w.db, w.plan_id = client, db, str(plan.id)
    w.admin = {'Authorization': 'Bearer ' + create_token(admin)}
    w.admin_id = admin.id
    w.make_employer = make_employer
    w.order = lambda emp: client.post(
        '/api/employer/checkout', headers=emp['headers'], json={'plan_id': w.plan_id}
    )
    w.complete = lambda emp, pid, outcome='SUCCESS', method=None: client.post(
        f'/api/payments/mock/{pid}/complete',
        headers=emp['headers'],
        json={'outcome': outcome, 'method': method},
    )
    w.plan_info = lambda emp: client.get('/api/employer/plan', headers=emp['headers']).json()
    yield w
    db.rollback()
    for employer_id in employers:
        user = db.query(User).filter_by(id=employer_id).first()
        if user:
            db.delete(user)
    db.commit()
    db.query(AdminAudit).filter_by(actor_id=admin.id).delete()
    db.query(EmployerPlan).filter_by(id=plan.id).delete()
    db.commit()
    db.delete(admin)
    db.commit()
    db.close()


def test_order_has_code_expiry_and_mock_flag(world):
    emp = world.make_employer('ord')
    order = world.order(emp)
    assert order.status_code == 201, order.text
    body = order.json()
    assert body['order_code'].startswith('MOCK-') and body['status'] == 'PENDING'
    assert body['checkout_url'] == '/checkout/' + body['id']
    detail = world.client.get('/api/employer/payments/' + body['id'], headers=emp['headers']).json()
    assert detail['is_mock'] is True and detail['provider'] == 'MOCK'
    ttl = datetime.fromisoformat(detail['expires_at']) - datetime.fromisoformat(detail['created_at'])
    assert ttl == timedelta(minutes=15)
    config = world.client.get('/api/payments/config').json()
    assert config['available'] and config['mode'] == 'mock' and config['order_ttl_minutes'] == 15


def test_success_activates_plan_exactly_once_and_is_terminal(world):
    emp = world.make_employer('ok')
    pid = world.order(emp).json()['id']
    first = world.complete(emp, pid, 'SUCCESS', 'QR')
    assert first.status_code == 200 and first.json()['status'] == 'SUCCEEDED'
    snapshot = world.plan_info(emp)
    assert snapshot['plan']['post_limit'] == 3 and snapshot['posts_remaining'] == 3
    # Duplicate and out-of-order callbacks change nothing.
    for outcome in ('SUCCESS', 'SUCCESS', 'FAILED', 'CANCELLED'):
        again = world.complete(emp, pid, outcome)
        assert again.status_code == 200 and again.json()['status'] == 'SUCCEEDED'
    assert world.plan_info(emp) == snapshot
    detail = world.client.get('/api/employer/payments/' + pid, headers=emp['headers']).json()
    assert detail['method'] == 'QR' and detail['confirmed_at']


@pytest.mark.parametrize(('outcome', 'status'), [('FAILED', 'FAILED'), ('CANCELLED', 'CANCELLED')])
def test_failed_and_cancelled_are_terminal_and_grant_nothing(world, outcome, status):
    emp = world.make_employer('bad')
    pid = world.order(emp).json()['id']
    assert world.complete(emp, pid, outcome).json()['status'] == status
    late = world.complete(emp, pid, 'SUCCESS')
    assert late.status_code == 200 and late.json()['status'] == status
    assert world.plan_info(emp)['plan']['code'] == 'FREE'


def test_expired_order_is_lazily_expired_and_cannot_settle(world):
    emp = world.make_employer('exp')
    read_first = world.order(emp).json()['id']
    settle_first = world.order(emp).json()['id']
    world.db.query(EmployerPayment).filter(EmployerPayment.id.in_([read_first, settle_first])).update(
        {'expires_at': datetime.utcnow() - timedelta(seconds=1)}
    )
    world.db.commit()
    detail = world.client.get('/api/employer/payments/' + read_first, headers=emp['headers'])
    assert detail.json()['status'] == 'EXPIRED'
    assert world.complete(emp, read_first).status_code == 409
    # Settling without reading first still rejects and marks the order expired.
    assert world.complete(emp, settle_first).status_code == 409
    world.db.expire_all()
    assert world.db.query(EmployerPayment).filter_by(id=settle_first).one().status == 'EXPIRED'
    assert world.plan_info(emp)['plan']['code'] == 'FREE'
    listing = world.client.get('/api/employer/payments', headers=emp['headers']).json()
    assert {p['status'] for p in listing} == {'EXPIRED'}


def test_webhook_signature_and_idempotency(world):
    emp = world.make_employer('hook')
    pid = world.order(emp).json()['id']
    provider = MockProvider()
    body, signature = provider.build_signed_callback(uuid.UUID(pid), 'SUCCESS', 'CARD')
    client = world.client
    assert client.post('/api/payments/webhook', content=body, headers={}).status_code == 401
    assert (
        client.post(
            '/api/payments/webhook', content=body, headers={'x-edushift-signature': 'bad'}
        ).status_code
        == 401
    )
    tampered = body.replace(b'SUCCESS', b'FAILED')
    assert (
        client.post(
            '/api/payments/webhook', content=tampered, headers={'x-edushift-signature': signature}
        ).status_code
        == 401
    )
    garbage = b'{"nope":1}'
    assert (
        client.post(
            '/api/payments/webhook', content=garbage, headers={'x-edushift-signature': provider.sign(garbage)}
        ).status_code
        == 401
    )
    for _ in range(2):
        ok = client.post('/api/payments/webhook', content=body, headers={'x-edushift-signature': signature})
        assert ok.status_code == 200 and ok.json()['status'] == 'SUCCEEDED'
    assert world.plan_info(emp)['posts_remaining'] == 3


def test_rate_limit_per_employer(world, monkeypatch):
    monkeypatch.setenv('PAYMENT_ORDERS_PER_HOUR', '2')
    first, second = world.make_employer('rl1'), world.make_employer('rl2')
    assert [world.order(first).status_code for _ in range(2)] == [201, 201]
    blocked = world.order(first)
    assert blocked.status_code == 429 and 'quá nhiều' in blocked.json()['detail']
    assert world.order(second).status_code == 201
    old = world.db.query(EmployerPayment).filter_by(employer_id=first['id']).all()
    for row in old:
        row.created_at = datetime.utcnow() - timedelta(hours=2)
    world.db.commit()
    assert world.order(first).status_code == 201


def test_authorization_boundaries(world):
    owner, other = world.make_employer('own'), world.make_employer('oth')
    pid = world.order(owner).json()['id']
    assert world.client.get('/api/employer/payments/' + pid, headers=other['headers']).status_code == 404
    assert world.complete(other, pid).status_code == 404
    assert world.client.get('/api/employer/payments', headers=other['headers']).json() == []
    world.db.expire_all()
    assert world.db.query(EmployerPayment).filter_by(id=pid).one().status == 'PENDING'
    assert world.client.get('/api/employer/payments/' + pid, headers=world.admin).status_code == 403
    assert world.complete({'headers': world.admin}, pid).status_code == 403
    admin_paths = ['/api/admin/payments', '/api/admin/payments/' + pid]
    for path in admin_paths:
        assert world.client.get(path, headers=owner['headers']).status_code == 403
        assert world.client.get(path).status_code == 401
    revoke = '/api/admin/payments/' + pid + '/revoke'
    assert world.client.post(revoke, headers=owner['headers'], json={}).status_code == 403
    assert world.client.post(revoke, json={}).status_code == 401


def test_disabled_mode_and_sandbox_alias(world, monkeypatch):
    emp = world.make_employer('dis')
    monkeypatch.setenv('PAYMENTS_MODE', 'disabled')
    assert world.order(emp).status_code == 503
    assert world.client.get('/api/payments/config').json()['available'] is False
    assert world.client.post('/api/payments/webhook', content=b'{}').status_code == 503
    monkeypatch.setenv('PAYMENTS_MODE', 'sandbox')
    assert payments_mode() == 'mock' and world.order(emp).status_code == 201
    monkeypatch.setenv('PAYMENTS_MODE', 'nonsense')
    assert payments_mode() == 'disabled'


def test_admin_list_filters_detail_and_mock_tag(world):
    a, b = world.make_employer('fa'), world.make_employer('fb')
    paid = world.order(a).json()['id']
    world.complete(a, paid, 'SUCCESS', 'WALLET')
    pending = world.order(b).json()['id']
    rows = world.client.get('/api/admin/payments', headers=world.admin, params={'employer': a['company']})
    assert [r['id'] for r in rows.json()] == [paid]
    assert rows.json()[0]['is_mock'] is True and rows.json()[0]['employer_name'] == a['company']
    by_status = world.client.get(
        '/api/admin/payments', headers=world.admin, params={'status': 'PENDING', 'employer': b['company']}
    )
    assert [r['id'] for r in by_status.json()] == [pending]
    today = datetime.utcnow().date()
    in_range = world.client.get(
        '/api/admin/payments',
        headers=world.admin,
        params={'employer': a['company'], 'date_from': str(today), 'date_to': str(today)},
    )
    assert len(in_range.json()) == 1
    past = world.client.get(
        '/api/admin/payments',
        headers=world.admin,
        params={'employer': a['company'], 'date_to': str(today - timedelta(days=1))},
    )
    assert past.json() == []
    assert (
        world.client.get('/api/admin/payments', headers=world.admin, params={'status': 'X'}).status_code
        == 422
    )
    detail = world.client.get('/api/admin/payments/' + paid, headers=world.admin).json()
    assert detail['method'] == 'WALLET' and detail['status'] == 'SUCCEEDED'
    assert (
        world.client.get('/api/admin/payments/' + str(uuid.uuid4()), headers=world.admin).status_code == 404
    )


def test_admin_revoke_removes_plan_and_records_actor(world):
    emp = world.make_employer('rev')
    pid = world.order(emp).json()['id']
    revoke = '/api/admin/payments/' + pid + '/revoke'
    assert world.client.post(revoke, headers=world.admin, json={}).status_code == 409  # still PENDING
    world.complete(emp, pid)
    assert world.plan_info(emp)['plan']['code'] != 'FREE'
    done = world.client.post(revoke, headers=world.admin, json={'reason': 'Kiểm thử'})
    assert done.status_code == 200, done.text
    body = done.json()
    assert body['status'] == 'SUCCEEDED' and body['revoked_at'] and body['revoke_reason'] == 'Kiểm thử'
    assert body['revoked_by_username'].startswith('padmin_')
    free = world.plan_info(emp)
    assert free['plan']['code'] == 'FREE' and free['expires_at'] is None
    assert world.client.post(revoke, headers=world.admin, json={}).status_code == 409
    audit = world.db.query(AdminAudit).filter_by(action='PAYMENT_REVOKE', target_id=pid).one()
    assert audit.actor_id == world.admin_id and json.loads(audit.detail)['subscription_changed'] is True


def test_revoke_one_of_two_stacked_purchases_keeps_the_other(world):
    emp = world.make_employer('stk')
    first, second = (world.order(emp).json()['id'] for _ in range(2))
    world.complete(emp, first)
    world.complete(emp, second)
    assert world.plan_info(emp)['plan']['post_limit'] == 6
    resp = world.client.post(f'/api/admin/payments/{second}/revoke', headers=world.admin, json={})
    assert resp.status_code == 200
    info = world.plan_info(emp)
    assert info['plan']['post_limit'] == 3 and info['plan']['code'] != 'FREE'
    world.db.expire_all()
    sub = world.db.query(EmployerSubscription).filter_by(employer_id=emp['id']).one()
    assert sub.expires_at > datetime.utcnow() + timedelta(days=28)


def test_revoke_after_other_plan_bought_does_not_touch_subscription(world):
    emp = world.make_employer('oth2')
    pid = world.order(emp).json()['id']
    world.complete(emp, pid)
    other = EmployerPlan(
        code='OTH_' + uuid.uuid4().hex[:8].upper(),
        name='Gói khác',
        post_limit=9,
        price=5000,
        duration_days=10,
        description='',
    )
    world.db.add(other)
    world.db.commit()
    try:
        pid2 = world.client.post(
            '/api/employer/checkout', headers=emp['headers'], json={'plan_id': str(other.id)}
        ).json()['id']
        world.complete(emp, pid2)
        resp = world.client.post(f'/api/admin/payments/{pid}/revoke', headers=world.admin, json={})
        assert resp.status_code == 200 and resp.json()['subscription_changed'] is False
        assert world.plan_info(emp)['plan']['post_limit'] == 9
    finally:
        world.db.query(EmployerSubscription).filter_by(employer_id=emp['id']).update(
            {'plan_id': world.plan_id}
        )
        world.db.query(EmployerPayment).filter_by(employer_id=emp['id']).delete()
        world.db.commit()
        world.db.query(EmployerPlan).filter_by(id=other.id).delete()
        world.db.commit()


def test_payment_config_validation():
    validate_payments_config(app_env='development', mode_raw='garbage', secret_raw='x')
    validate_payments_config(app_env='production', mode_raw='mock', secret_raw=None)
    validate_payments_config(app_env='production', mode_raw='sandbox', secret_raw='s' * 32)
    validate_payments_config(app_env='production', mode_raw=None, secret_raw='')
    with pytest.raises(RuntimeError):
        validate_payments_config(app_env='production', mode_raw='stripe', secret_raw=None)
    with pytest.raises(RuntimeError):
        validate_payments_config(app_env='production', mode_raw='mock', secret_raw='short')
