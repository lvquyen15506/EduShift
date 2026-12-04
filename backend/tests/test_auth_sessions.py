"""Phase 2 auth session tests: short-lived JWTs, rotating refresh tokens, and session revocation."""

import hashlib
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from jose import jwt


def _require_db():
    try:
        from app.database import engine

        with engine.connect() as connection:
            connection.exec_driver_sql('SELECT 1')
    except Exception as exc:
        pytest.skip(f'PostgreSQL integration database unavailable: {exc}')


@pytest.fixture
def clean_attempts():
    _require_db()
    from app import models
    from app.database import SessionLocal

    def _clear():
        with SessionLocal() as db:
            db.query(models.LoginAttempt).delete(synchronize_session=False)
            db.commit()

    _clear()
    try:
        yield
    finally:
        _clear()


def _create_user(role='STUDENT', password='ValidPass123'):
    from app import models
    from app.core.security import pwd_context
    from app.database import SessionLocal

    marker = uuid.uuid4().hex[:12]
    email = f'p2_{marker}@example.com'
    username = f'p2_{marker}'
    with SessionLocal() as db:
        user = models.User(
            username=username,
            email=email,
            password_hash=pwd_context.hash(password),
            role=role,
        )
        db.add(user)
        db.flush()
        if role == 'STUDENT':
            db.add(models.Student(user_id=user.id, full_name=f'Student {marker}'))
        elif role == 'EMPLOYER':
            db.add(models.Employer(user_id=user.id, company_name=f'Company {marker}'))
        db.commit()
        db.refresh(user)
        return user.id, username, email, password


def _delete_user(user_id):
    from app import models
    from app.database import SessionLocal

    with SessionLocal() as db:
        db.query(models.AdminAudit).filter_by(actor_id=user_id).delete(synchronize_session=False)
        user = db.query(models.User).filter_by(id=user_id).first()
        if user:
            db.query(models.EmailOtp).filter_by(email=user.email).delete(synchronize_session=False)
            db.delete(user)
        db.commit()


def test_login_and_register_verify_web_vs_mobile(clean_attempts, monkeypatch, verified_register):
    from app import models
    from app.core.config import ALGORITHM, SECRET_KEY
    from app.database import SessionLocal
    from app.main import app
    from app.services import otp as otp_service

    client = TestClient(app)
    uid, _, email, password = _create_user()
    marker = uuid.uuid4().hex[:10]
    reg_email = f'reg_{marker}@example.com'
    reg_uid = None
    try:
        # Web login (default) sets HttpOnly cookie scoped to /api/auth and omits refresh_token from JSON.
        web_res = client.post('/api/auth/login', json={'identifier': email, 'password': password})
        assert web_res.status_code == 200, web_res.text
        web_body = web_res.json()
        assert 'refresh_token' not in web_body
        assert web_body['expires_in'] == 30 * 60
        assert web_body['token_type'] == 'bearer'

        set_cookie = web_res.headers.get('set-cookie', '')
        assert 'edushift_refresh=' in set_cookie
        assert 'httponly' in set_cookie.lower()
        assert 'path=/api/auth' in set_cookie.lower()
        assert 'samesite=lax' in set_cookie.lower()
        assert 'secure' not in set_cookie.lower()

        raw_cookie_token = web_res.cookies.get('edushift_refresh')
        assert raw_cookie_token
        claims = jwt.decode(web_body['access_token'], SECRET_KEY, algorithms=[ALGORITHM])
        assert claims['sub'] == str(uid)
        assert claims['role'] == 'STUDENT'
        assert claims['tv'] == 0
        assert claims['type'] == 'access'

        # Refresh token is stored only as SHA-256 hash.
        token_hash = hashlib.sha256(raw_cookie_token.encode('utf-8')).hexdigest()
        with SessionLocal() as db:
            row = db.query(models.RefreshToken).filter_by(user_id=uid, token_hash=token_hash).first()
            assert row is not None

        # Mobile login returns refresh_token in JSON body and sets no cookie.
        mobile_client = TestClient(app)
        mob_res = mobile_client.post(
            '/api/auth/login',
            json={'identifier': email, 'password': password, 'client': 'mobile'},
        )
        assert mob_res.status_code == 200, mob_res.text
        mob_body = mob_res.json()
        assert mob_body['refresh_token']
        assert mob_body['expires_in'] == 30 * 60
        assert 'set-cookie' not in mob_res.headers

        # Production sets Secure on cookie.
        monkeypatch.setenv('APP_ENV', 'production')
        prod_res = TestClient(app).post('/api/auth/login', json={'identifier': email, 'password': password})
        assert prod_res.status_code == 200
        assert 'secure' in prod_res.headers.get('set-cookie', '').lower()
        monkeypatch.delenv('APP_ENV', raising=False)

        # Mobile register/verify returns refresh_token in JSON body without cookie.
        sent = []
        monkeypatch.setattr(
            otp_service, 'send_otp_email', lambda addr, code, purpose: sent.append((addr, code, purpose))
        )
        req_reg = mobile_client.post(
            '/api/auth/register',
            json={
                'role': 'STUDENT',
                'username': f'reg_{marker}',
                'full_name': 'Mobile Register',
                'email': reg_email,
                'password': 'ValidPass123',
            },
        )
        assert req_reg.status_code == 202
        ver_reg = mobile_client.post(
            '/api/auth/register/verify',
            json={
                'email': reg_email,
                'code': sent[-1][1],
                'client': 'mobile',
            },
        )
        assert ver_reg.status_code == 201, ver_reg.text
        ver_body = ver_reg.json()
        reg_uid = uuid.UUID(ver_body['user_id'])
        assert ver_body['refresh_token']
        assert ver_body['expires_in'] == 30 * 60
        assert 'set-cookie' not in ver_reg.headers
    finally:
        _delete_user(uid)
        if reg_uid:
            _delete_user(reg_uid)


def test_refresh_rotation_grace_and_reuse_revocation(clean_attempts):
    from app import models
    from app.database import SessionLocal
    from app.main import app

    uid, _, email, password = _create_user()
    try:
        # Web logout/rotation & reuse after 60s grace window.
        web_client = TestClient(app)
        login_res = web_client.post('/api/auth/login', json={'identifier': email, 'password': password})
        assert login_res.status_code == 200
        token_1 = login_res.cookies.get('edushift_refresh')
        assert token_1

        ref_res = web_client.post('/api/auth/refresh')
        assert ref_res.status_code == 200, ref_res.text
        ref_body = ref_res.json()
        assert 'refresh_token' not in ref_body
        assert ref_body['token_type'] == 'bearer'
        assert ref_body['expires_in'] == 30 * 60
        token_2 = ref_res.cookies.get('edushift_refresh')
        assert token_2 and token_2 != token_1

        # Parallel tab reuse within 60s grace works and stays in the same family.
        grace_client = TestClient(app)
        grace_client.cookies.set('edushift_refresh', token_1)
        grace_res = grace_client.post('/api/auth/refresh')
        assert grace_res.status_code == 200, grace_res.text
        token_3 = grace_res.cookies.get('edushift_refresh')
        assert token_3 and token_3 not in {token_1, token_2}

        with SessionLocal() as db:
            h1 = hashlib.sha256(token_1.encode('utf-8')).hexdigest()
            h2 = hashlib.sha256(token_2.encode('utf-8')).hexdigest()
            h3 = hashlib.sha256(token_3.encode('utf-8')).hexdigest()
            r1 = db.query(models.RefreshToken).filter_by(token_hash=h1).one()
            r2 = db.query(models.RefreshToken).filter_by(token_hash=h2).one()
            r3 = db.query(models.RefreshToken).filter_by(token_hash=h3).one()
            assert r1.family_id == r2.family_id == r3.family_id
            # Simulate token_1 having been rotated > 60 seconds ago.
            r1.rotated_at = datetime.utcnow() - timedelta(seconds=61)
            db.commit()

        # Replaying token_1 after grace period fails (401) and revokes the whole family.
        stale_client = TestClient(app)
        stale_client.cookies.set('edushift_refresh', token_1)
        reused = stale_client.post('/api/auth/refresh')
        assert reused.status_code == 401
        assert reused.json()['detail'] == 'Phiên đăng nhập đã hết hạn'
        assert 'edushift_refresh=""' in reused.headers.get(
            'set-cookie', ''
        ) or 'Max-Age=0' in reused.headers.get('set-cookie', '')

        # Newer tokens in the same family (token_2, token_3) are now revoked too.
        assert web_client.post('/api/auth/refresh').status_code == 401
        assert grace_client.post('/api/auth/refresh').status_code == 401

        # Mobile refresh rotation works via JSON body and sets no cookie.
        mob_client = TestClient(app)
        mob_login = mob_client.post(
            '/api/auth/login', json={'identifier': email, 'password': password, 'client': 'mobile'}
        )
        assert mob_login.status_code == 200
        mob_r1 = mob_login.json()['refresh_token']
        mob_ref = mob_client.post('/api/auth/refresh', json={'refresh_token': mob_r1})
        assert mob_ref.status_code == 200, mob_ref.text
        mob_body = mob_ref.json()
        assert mob_body['refresh_token'] and mob_body['refresh_token'] != mob_r1
        assert mob_body['expires_in'] == 30 * 60
        assert 'set-cookie' not in mob_ref.headers

        # Expired refresh token -> 401 and clears cookie.
        h_mob2 = hashlib.sha256(mob_body['refresh_token'].encode('utf-8')).hexdigest()
        with SessionLocal() as db:
            row = db.query(models.RefreshToken).filter_by(token_hash=h_mob2).one()
            row.expires_at = datetime.utcnow() - timedelta(seconds=1)
            db.commit()
        exp_res = mob_client.post('/api/auth/refresh', json={'refresh_token': mob_body['refresh_token']})
        assert exp_res.status_code == 401
        assert exp_res.json()['detail'] == 'Phiên đăng nhập đã hết hạn'
    finally:
        _delete_user(uid)


def test_logout_logout_all_and_password_reset_revocation(clean_attempts, monkeypatch):
    from app.main import app
    from app.services import otp as otp_service

    uid, _, email, password = _create_user()
    try:
        # Web logout revokes presented cookie token without requiring access token and returns 204.
        web_client = TestClient(app)
        login_web = web_client.post('/api/auth/login', json={'identifier': email, 'password': password})
        assert login_web.status_code == 200
        cookie_tok = login_web.cookies.get('edushift_refresh')

        out_res = web_client.post('/api/auth/logout')
        assert out_res.status_code == 204
        assert 'Max-Age=0' in out_res.headers.get('set-cookie', '')

        # Even if client keeps old cookie value, refresh fails.
        web_client.cookies.set('edushift_refresh', cookie_tok)
        assert web_client.post('/api/auth/refresh').status_code == 401

        # Mobile logout revokes body token.
        mob_client = TestClient(app)
        login_mob = mob_client.post(
            '/api/auth/login', json={'identifier': email, 'password': password, 'client': 'mobile'}
        )
        assert login_mob.status_code == 200
        mob_refresh = login_mob.json()['refresh_token']
        assert mob_client.post('/api/auth/logout', json={'refresh_token': mob_refresh}).status_code == 204
        assert mob_client.post('/api/auth/refresh', json={'refresh_token': mob_refresh}).status_code == 401

        # logout-all requires access token and revokes all access + refresh tokens.
        assert TestClient(app).post('/api/auth/logout-all').status_code == 401

        s1 = TestClient(app)
        s2 = TestClient(app)
        l1 = s1.post('/api/auth/login', json={'identifier': email, 'password': password})
        l2 = s2.post('/api/auth/login', json={'identifier': email, 'password': password, 'client': 'mobile'})
        h1 = {'Authorization': 'Bearer ' + l1.json()['access_token']}
        h2 = {'Authorization': 'Bearer ' + l2.json()['access_token']}
        r2 = l2.json()['refresh_token']

        assert s1.get('/api/auth/me', headers=h1).status_code == 200
        all_out = s1.post('/api/auth/logout-all', headers=h1)
        assert all_out.status_code == 204
        assert 'Max-Age=0' in all_out.headers.get('set-cookie', '')

        assert s1.get('/api/auth/me', headers=h1).status_code == 401
        assert s2.get('/api/auth/me', headers=h2).status_code == 401
        assert s1.post('/api/auth/refresh').status_code == 401
        assert s2.post('/api/auth/refresh', json={'refresh_token': r2}).status_code == 401

        # Password reset confirm increments token_version and invalidates old access + refresh tokens.
        l3 = s1.post('/api/auth/login', json={'identifier': email, 'password': password, 'client': 'mobile'})
        assert l3.status_code == 200
        h3 = {'Authorization': 'Bearer ' + l3.json()['access_token']}
        r3 = l3.json()['refresh_token']
        assert s1.get('/api/auth/me', headers=h3).status_code == 200

        sent = []
        monkeypatch.setattr(
            otp_service, 'send_otp_email', lambda addr, code, purpose: sent.append((addr, code, purpose))
        )
        assert s1.post('/api/auth/password-reset/request', json={'email': email}).status_code == 202
        reset_res = s1.post(
            '/api/auth/password-reset/confirm',
            json={
                'email': email,
                'code': sent[-1][1],
                'new_password': 'NewValidPass456',
            },
        )
        assert reset_res.status_code == 200
        assert s1.get('/api/auth/me', headers=h3).status_code == 401
        assert s1.post('/api/auth/refresh', json={'refresh_token': r3}).status_code == 401
    finally:
        _delete_user(uid)


def test_admin_deactivate_role_change_and_token_claims(clean_attempts):
    from app import models
    from app.core.config import ALGORITHM, SECRET_KEY
    from app.core.security import create_token
    from app.database import SessionLocal
    from app.main import app

    admin_id, _, _, _ = _create_user(role='ADMIN')
    user_id, _, email, password = _create_user(role='STUDENT')
    try:
        with SessionLocal() as db:
            admin = db.query(models.User).filter_by(id=admin_id).one()
            user = db.query(models.User).filter_by(id=user_id).one()
            admin_headers = {'Authorization': 'Bearer ' + create_token(admin)}

            # Expired access token -> 401.
            expired = create_token(user, expires_delta=timedelta(seconds=-10))
            assert (
                TestClient(app)
                .get('/api/auth/me', headers={'Authorization': 'Bearer ' + expired})
                .status_code
                == 401
            )

            # Missing tv claim or wrong type claim -> 401.
            exp = datetime.now(UTC) + timedelta(minutes=10)
            missing_tv = jwt.encode(
                {'sub': str(user.id), 'role': user.role, 'exp': exp, 'type': 'access'},
                SECRET_KEY,
                algorithm=ALGORITHM,
            )
            wrong_type = jwt.encode(
                {'sub': str(user.id), 'role': user.role, 'tv': 0, 'exp': exp, 'type': 'refresh'},
                SECRET_KEY,
                algorithm=ALGORITHM,
            )
            assert (
                TestClient(app)
                .get('/api/auth/me', headers={'Authorization': 'Bearer ' + missing_tv})
                .status_code
                == 401
            )
            assert (
                TestClient(app)
                .get('/api/auth/me', headers={'Authorization': 'Bearer ' + wrong_type})
                .status_code
                == 401
            )

        client = TestClient(app)
        login_res = client.post(
            '/api/auth/login', json={'identifier': email, 'password': password, 'client': 'mobile'}
        )
        assert login_res.status_code == 200
        user_headers = {'Authorization': 'Bearer ' + login_res.json()['access_token']}
        user_refresh = login_res.json()['refresh_token']
        assert client.get('/api/auth/me', headers=user_headers).status_code == 200

        # Admin role change invalidates old access token.
        role_res = client.patch(
            f'/api/admin/users/{user_id}', headers=admin_headers, json={'role': 'EMPLOYER'}
        )
        assert role_res.status_code == 200, role_res.text
        assert client.get('/api/auth/me', headers=user_headers).status_code == 401
        assert client.post('/api/auth/refresh', json={'refresh_token': user_refresh}).status_code == 401

        # Re-login, then admin deactivates user -> kills access token and refresh returns 401.
        login2 = client.post('/api/auth/login', json={'identifier': email, 'password': password})
        assert login2.status_code == 200
        headers2 = {'Authorization': 'Bearer ' + login2.json()['access_token']}
        assert client.get('/api/auth/me', headers=headers2).status_code == 200

        deact = client.patch(f'/api/admin/users/{user_id}', headers=admin_headers, json={'is_active': False})
        assert deact.status_code == 200
        assert client.get('/api/auth/me', headers=headers2).status_code == 401

        ref_deact = client.post('/api/auth/refresh')
        assert ref_deact.status_code == 401
        assert ref_deact.json()['detail'] == 'Phiên đăng nhập đã hết hạn'
        assert 'Max-Age=0' in ref_deact.headers.get('set-cookie', '')

        # Even if re-activated, the old access token issued before deactivation stays invalid (tv bumped).
        assert (
            client.patch(
                f'/api/admin/users/{user_id}', headers=admin_headers, json={'is_active': True}
            ).status_code
            == 200
        )
        assert client.get('/api/auth/me', headers=headers2).status_code == 401
    finally:
        _delete_user(user_id)
        _delete_user(admin_id)
