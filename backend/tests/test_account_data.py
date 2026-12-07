"""Self-service data export (GET /api/me/export) and account deletion (DELETE /api/me)."""

import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app import models
from app.core.security import pwd_context
from app.database import SessionLocal
from app.main import app
from app.services.account_data import DELETED_NAME, EXPORT_LIMIT

PASSWORD = 'TestPass123!'


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def created():
    ids: list[str] = []
    yield ids
    with SessionLocal() as db:
        db.query(models.LoginAttempt).filter(models.LoginAttempt.identifier_key.in_(ids)).delete(
            synchronize_session=False
        )
        for user_id in ids:
            user = db.get(models.User, uuid.UUID(user_id))
            if user:
                db.delete(user)
        db.commit()


@pytest.fixture
def register(client, verified_register, created):
    def make(role):
        name = f'acc_{role.lower()}_{uuid.uuid4().hex[:8]}'
        body = {'role': role, 'username': name, 'password': PASSWORD}
        body['full_name' if role == 'STUDENT' else 'company_name'] = name
        response = verified_register(client, body)
        assert response.status_code == 201, response.text
        data = response.json()
        created.append(data['user_id'])
        if role == 'EMPLOYER':
            with SessionLocal() as db:
                db.query(models.Employer).filter_by(user_id=data['user_id']).update({'is_verified': True})
                db.commit()
        headers = {'Authorization': 'Bearer ' + data['access_token']}
        return headers, data['user_id'], name

    return make


def _delete(client, headers, password=PASSWORD):
    return client.request('DELETE', '/api/me', headers=headers, json={'password': password})


def _shift(client, employer, title, days=14):
    start = (datetime.now(UTC) + timedelta(days=days)).replace(hour=8, minute=0, second=0, microsecond=0)
    response = client.post(
        '/api/shifts',
        headers=employer,
        json={
            'title': title,
            'description': 'x',
            'location': 'Hà Nội',
            'start_time': start.isoformat(),
            'end_time': (start + timedelta(hours=3)).isoformat(),
            'hourly_rate': 30000,
            'required_workers': 1,
            'required_skills': [],
        },
    )
    assert response.status_code == 201, response.text
    return response.json()['id'], start


def _free_slot(client, student, start):
    response = client.post(
        '/api/schedules',
        headers=student,
        json={
            'title': 'Rảnh',
            'type': 'FREE',
            'start_time': (start - timedelta(hours=1)).isoformat(),
            'end_time': (start + timedelta(hours=4)).isoformat(),
        },
    )
    assert response.status_code == 201, response.text


def test_export_requires_auth(client):
    assert client.get('/api/me/export').status_code == 401
    assert client.request('DELETE', '/api/me', json={'password': 'x'}).status_code == 401


def test_export_contains_own_data_and_no_secrets(client, register):
    student, student_id, name = register('STUDENT')
    employer, employer_id, company = register('EMPLOYER')
    shift_id, start = _shift(client, employer, 'Ca xuất dữ liệu')
    _free_slot(client, student, start)
    assert client.post('/api/applications', headers=student, json={'shift_id': shift_id}).status_code == 201
    client.post(
        '/api/push-tokens',
        headers=student,
        json={'token': 'ExponentPushToken[secret-abc]', 'platform': 'android'},
    )

    response = client.get('/api/me/export', headers=student)
    assert response.status_code == 200
    assert 'attachment' in response.headers['content-disposition']
    data = response.json()
    assert data['account']['id'] == student_id and data['profile']['full_name'] == name
    assert data['applications'][0]['shift_title'] == 'Ca xuất dữ liệu'
    assert data['push_token']['platform'] == 'android'
    raw = response.text
    assert 'password_hash' not in raw and 'secret-abc' not in raw and 'token_hash' not in raw
    assert pwd_context.hash('x')[:4] not in raw  # no bcrypt/argon hash prefix leaked

    mine = client.get('/api/me/export', headers=employer).json()
    assert mine['account']['id'] == employer_id and mine['profile']['company_name'] == company
    assert mine['shifts'][0]['applications_by_status'] == {'PENDING': 1}
    assert 'full_name' not in json.dumps(mine['shifts'])  # applicants' identity is not exported
    assert mine['payments'] == [] or isinstance(mine['payments'], list)
    assert mine['subscription'] is None or 'plan_id' in mine['subscription']


def test_export_is_rate_limited(client, register):
    student, _, _ = register('STUDENT')
    for _ in range(EXPORT_LIMIT):
        assert client.get('/api/me/export', headers=student).status_code == 200
    assert client.get('/api/me/export', headers=student).status_code == 429


def test_delete_needs_correct_password(client, register):
    student, _, name = register('STUDENT')
    assert _delete(client, student, 'WrongPass999!').status_code == 403
    assert client.get('/api/auth/me', headers=student).status_code == 200
    assert client.post('/api/auth/login', json={'identifier': name, 'password': PASSWORD}).status_code == 200


def test_deleted_student_is_anonymised_and_locked_out(client, register, tmp_path, monkeypatch):
    monkeypatch.setenv('MEDIA_ROOT', str(tmp_path))
    student, student_id, name = register('STUDENT')
    refresh_cookie = client.cookies.get('edushift_refresh')
    assert refresh_cookie
    employer, _, _ = register('EMPLOYER')
    shift_id, start = _shift(client, employer, 'Ca có sinh viên xoá')
    _free_slot(client, student, start)
    assert client.post('/api/applications', headers=student, json={'shift_id': shift_id}).status_code == 201
    client.patch('/api/auth/profile', headers=student, json={'phone': '0900000000', 'university': 'ĐH A'})
    avatar = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='
    assert client.patch('/api/auth/avatar', headers=student, json={'avatar_data': avatar}).status_code == 200
    with SessionLocal() as db:
        key = db.get(models.User, uuid.UUID(student_id)).avatar_key
    assert key and (tmp_path / key).exists()

    assert _delete(client, student).status_code == 204

    assert not (tmp_path / key).exists()
    assert client.get('/api/auth/me', headers=student).status_code == 401
    assert client.post('/api/auth/login', json={'identifier': name, 'password': PASSWORD}).status_code == 401
    stale = TestClient(app)
    stale.cookies.set('edushift_refresh', refresh_cookie, path='/api/auth')
    assert stale.post('/api/auth/refresh').status_code == 401
    with SessionLocal() as db:
        user = db.get(models.User, uuid.UUID(student_id))
        assert user.email is None and user.username is None and user.avatar_key is None
        assert user.deleted_at is not None and not user.is_active and user.token_version >= 1
        assert user.student_profile.full_name == DELETED_NAME
        assert user.student_profile.phone is None and user.student_profile.university is None
        assert db.query(models.Schedule).filter_by(student_id=user.id).count() == 0
        assert db.query(models.Application).filter_by(student_id=user.id).count() == 0  # pending removed
        active_refresh = db.query(models.RefreshToken).filter_by(user_id=user.id, revoked_at=None).count()
        assert active_refresh == 0
    # The employer no longer sees the deleted student as a candidate.
    candidates = client.get('/api/candidates', headers=employer)
    assert candidates.status_code == 200
    assert all(item.get('id') != student_id for item in candidates.json())


def test_deleted_student_keeps_history_for_employer(client, register):
    student, student_id, _ = register('STUDENT')
    employer, _, _ = register('EMPLOYER')
    shift_id, start = _shift(client, employer, 'Ca đã nhận')
    _free_slot(client, student, start)
    application = client.post('/api/applications', headers=student, json={'shift_id': shift_id}).json()
    accepted = client.patch(f'/api/applications/{application["application_id"]}/accept', headers=employer)
    assert accepted.status_code == 200, accepted.text

    assert _delete(client, student).status_code == 204

    rows = client.get(f'/api/shifts/{shift_id}/applications', headers=employer).json()
    assert len(rows) == 1 and rows[0]['name'] == DELETED_NAME and rows[0]['status'] == 'CANCELLED'
    assert rows[0]['avatar_url'] is None
    notices = client.get('/api/notifications', headers=employer).json()
    assert any('đã xoá tài khoản' in n['body'] for n in notices)


def test_deleted_employer_closes_shifts_and_notifies_students(client, register):
    student, _, _ = register('STUDENT')
    employer, employer_id, _ = register('EMPLOYER')
    shift_id, start = _shift(client, employer, 'Ca sẽ đóng')
    _free_slot(client, student, start)
    assert client.post('/api/applications', headers=student, json={'shift_id': shift_id}).status_code == 201

    assert _delete(client, employer).status_code == 204

    with SessionLocal() as db:
        user = db.get(models.User, uuid.UUID(employer_id))
        assert user.employer_profile.company_name == DELETED_NAME
        assert user.employer_profile.is_verified is False
        assert db.get(models.JobShift, uuid.UUID(shift_id)).status == 'CLOSED'
        assert db.query(models.Application).filter_by(shift_id=uuid.UUID(shift_id)).one().status == 'REJECTED'
    public = client.get('/api/public/shifts?limit=24').json()['items']
    assert all(item['id'] != shift_id for item in public)
    notices = client.get('/api/notifications', headers=student).json()
    assert any('không còn' in n['body'] for n in notices)


def test_last_admin_cannot_self_delete(client, created):
    password = 'AdminPass123'
    with SessionLocal() as db:
        admin = models.User(
            username='adm_' + uuid.uuid4().hex[:8],
            email=f'{uuid.uuid4().hex[:8]}@example.com',
            password_hash=pwd_context.hash(password),
            role='ADMIN',
        )
        db.add(admin)
        db.commit()
        admin_id, identifier = str(admin.id), admin.username
        others = [
            u.id
            for u in db.query(models.User).filter(
                models.User.role == 'ADMIN',
                models.User.id != admin.id,
                models.User.is_active.is_(True),
                models.User.deleted_at.is_(None),
            )
        ]
        db.query(models.User).filter(models.User.id.in_(others)).update(
            {'is_active': False}, synchronize_session=False
        )
        db.commit()
    created.append(admin_id)
    try:
        token = client.post('/api/auth/login', json={'identifier': identifier, 'password': password}).json()[
            'access_token'
        ]
        headers = {'Authorization': 'Bearer ' + token}
        assert _delete(client, headers, password).status_code == 409
        assert client.get('/api/auth/me', headers=headers).status_code == 200
    finally:
        with SessionLocal() as db:
            db.query(models.User).filter(models.User.id.in_(others)).update(
                {'is_active': True}, synchronize_session=False
            )
            db.commit()
