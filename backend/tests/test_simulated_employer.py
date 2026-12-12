"""Demo employers: created by an admin only, usable at once, and always labelled for students."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

LABEL = '[Mô phỏng] '


@pytest.fixture
def api():
    try:
        from app.database import SessionLocal, engine

        with engine.connect() as connection:
            connection.exec_driver_sql('SELECT 1')
    except Exception as exc:
        pytest.skip(f'PostgreSQL integration database unavailable: {exc}')

    from fastapi.testclient import TestClient

    from app.core.security import create_token, pwd_context
    from app.main import app
    from app.models import AdminAudit, User

    marker = 'simulated_' + uuid.uuid4().hex[:12]
    session = SessionLocal()
    admin = User(username=marker + '_admin', role='ADMIN', password_hash=pwd_context.hash('TestPass123!'))
    session.add(admin)
    session.commit()
    client = TestClient(app)
    headers = {'Authorization': 'Bearer ' + create_token(admin)}

    def create(role, suffix, **extra):
        name = marker + suffix
        body = {'username': name, 'email': name + '@example.com', 'password': 'TestPass123!'}
        return client.post(
            '/api/admin/users', headers=headers, json={**body, 'role': role, 'name': name, **extra}
        )

    def login(user_id):
        session.expire_all()
        return {'Authorization': 'Bearer ' + create_token(session.get(User, uuid.UUID(user_id)))}

    try:
        yield client, headers, create, login
    finally:
        session.rollback()
        session.query(AdminAudit).filter_by(actor_id=admin.id).delete()
        for user in session.query(User).filter(User.username.startswith(marker, autoescape=True)):
            session.delete(user)
        session.commit()
        session.close()


def test_simulated_employer_posts_without_tax_code_and_is_always_labelled(api):
    client, admin, create, login = api
    created = create('EMPLOYER', '_cafe', is_simulated=True)
    assert created.status_code == 201, created.text
    employer_id, name = created.json()['id'], created.json()['name']
    assert created.json()['is_simulated'] is True and created.json()['is_verified'] is True
    employer = login(employer_id)
    student_id = create('STUDENT', '_student').json()['id']
    student = login(student_id)
    assert client.put(f'/api/employers/{employer_id}/follow', headers=student).status_code == 200

    start = (datetime.now(UTC) + timedelta(days=20)).replace(hour=2, minute=0, second=0, microsecond=0)
    matched = login(create('STUDENT', '_matched').json()['id'])
    free = {
        'title': 'Rảnh',
        'type': 'FREE',
        'start_time': (start - timedelta(hours=1)).isoformat(),
        'end_time': (start + timedelta(hours=5)).isoformat(),
    }
    assert client.post('/api/schedules', headers=matched, json=free).status_code == 201
    shift = client.post(
        '/api/shifts',
        headers=employer,
        json={
            'title': 'Ca demo ' + name,
            'location': 'Thái Nguyên',
            'start_time': start.isoformat(),
            'end_time': (start + timedelta(hours=3)).isoformat(),
            'required_workers': 1,
        },
    )
    assert shift.status_code == 201, shift.text
    shift_id = shift.json()['id']
    invited = client.post(
        f'/api/shifts/{shift_id}/invitations', headers=employer, json={'student_id': student_id}
    )
    assert invited.status_code == 201, invited.text

    label = LABEL + name
    detail = client.get(f'/api/shifts/{shift_id}', headers=student).json()
    assert detail['company_name'] == label and detail['is_simulated'] is True
    profile = client.get(f'/api/employers/{employer_id}/profile', headers=student).json()
    assert profile['name'] == label and profile['is_simulated'] is True and profile['verified'] is False
    followed = client.get('/api/student/followed-employers', headers=student).json()
    assert [item['name'] for item in followed] == [label]
    applications = client.get('/api/student/applications', headers=student).json()
    assert [item['company_name'] for item in applications] == [label]
    sent = client.get('/api/notifications', headers=student).json()
    assert len(sent) == 2 and all(label in item['title'] + item['body'] for item in sent)
    sent = client.get('/api/notifications', headers=matched).json()
    assert [(item['kind'], item['title']) for item in sent] == [('MATCH', LABEL + 'Có ca làm phù hợp')]

    # Renaming the business cannot drop the label, and it never carries a tax code.
    renamed = client.patch('/api/auth/profile', headers=employer, json={'company_name': 'Quán thật'})
    assert renamed.status_code == 200 and renamed.json()['profile']['company_name'] == 'Quán thật'
    assert (
        client.get(f'/api/shifts/{shift_id}', headers=student).json()['company_name'] == LABEL + 'Quán thật'
    )
    tax = {'tax_code': '0300588569'}
    assert client.patch('/api/auth/profile', headers=employer, json=tax).status_code == 409
    assert client.patch(f'/api/admin/users/{employer_id}', headers=admin, json=tax).status_code == 409

    # Approval can be withdrawn and given back like for any other business.
    verify = f'/api/admin/employers/{employer_id}/verify'
    for value in (False, True):
        assert client.patch(verify, headers=admin, json={'is_verified': value}).status_code == 200


def test_only_an_admin_can_create_one_and_only_for_employers(api, verified_register):
    client, admin, create, _ = api
    assert create('STUDENT', '_s', is_simulated=True).status_code == 422
    assert create('EMPLOYER', '_t', is_simulated=True, tax_code='0300588569').status_code == 422
    real = create('EMPLOYER', '_real')
    assert real.json()['is_simulated'] is False and real.json()['is_verified'] is False
    changed = client.patch(
        '/api/admin/users/' + real.json()['id'], headers=admin, json={'is_simulated': True}
    )
    assert changed.json()['is_simulated'] is False

    name = real.json()['username'] + '_self'
    body = {'role': 'EMPLOYER', 'username': name, 'company_name': name, 'password': 'TestPass123!'}
    registered = verified_register(client, {**body, 'is_simulated': True})
    assert registered.status_code == 201, registered.text
    me = client.get(
        '/api/auth/me', headers={'Authorization': 'Bearer ' + registered.json()['access_token']}
    ).json()
    assert me['profile']['is_simulated'] is False and me['profile']['is_verified'] is False


def test_admin_dashboard_counts_demo_businesses_and_skips_removed_ones_awaiting_approval(api):
    client, admin, create, _ = api

    def stats():
        return client.get('/api/admin/dashboard', headers=admin).json()['stats']

    before = stats()
    create('EMPLOYER', '_demo', is_simulated=True)
    waiting = create('EMPLOYER', '_wait', tax_code='0300588569').json()
    after = stats()
    assert after['simulated_employers'] == before['simulated_employers'] + 1
    assert after['unverified_employers'] == before['unverified_employers'] + 1
    assert 'leave_requests' in after
    assert client.delete('/api/admin/users/' + waiting['id'], headers=admin).status_code in (200, 204)
    assert stats()['unverified_employers'] == before['unverified_employers']
