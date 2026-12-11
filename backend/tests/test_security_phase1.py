"""Phase 1 security hardening tests: fail-fast config, brute-force protection, and password policy."""

import uuid
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient


def _require_db():
    try:
        from app.database import engine

        with engine.connect() as connection:
            connection.exec_driver_sql('SELECT 1')
    except Exception as exc:
        pytest.skip(f'PostgreSQL integration database unavailable: {exc}')


@pytest.fixture
def clear_login_attempts():
    _require_db()
    from app import models
    from app.database import SessionLocal

    def _clear():
        with SessionLocal() as db:
            db.query(models.LoginAttempt).delete(synchronize_session=False)
            db.commit()

    _clear()
    try:
        yield _clear
    finally:
        _clear()


def test_production_config_validation():
    from app.core.config import validate_runtime_config

    good_secret = 'x' * 32
    good_cors = 'https://edushift.site, https://www.edushift.site'

    # Development defaults to local web origins when CORS_ORIGINS is unset (never '*' with credentials).
    dev_secret, dev_origins = validate_runtime_config('development', None, None)
    assert dev_secret == 'edushift-development-secret-change-me'
    assert dev_origins == ['http://localhost:3000', 'http://127.0.0.1:3000']
    with pytest.raises(RuntimeError, match='CORS_ORIGINS'):
        validate_runtime_config('development', None, '*')

    # Production accepts strong secret and explicit origins.
    secret, origins = validate_runtime_config('production', good_secret, good_cors)
    assert secret == good_secret
    assert origins == ['https://edushift.site', 'https://www.edushift.site']

    # Production rejects missing, default, or short JWT_SECRET.
    for bad_secret in (
        None,
        '',
        '   ',
        'edushift-development-secret-change-me',
        'edushift-compose-secret-change-me',
        'too-short-secret-under-32-chars',
    ):
        with pytest.raises(RuntimeError, match='JWT_SECRET'):
            validate_runtime_config('production', bad_secret, good_cors)

    # Production rejects missing, empty, or wildcard CORS_ORIGINS.
    for bad_cors in (None, '', ' , ', '*', 'https://edushift.site,*'):
        with pytest.raises(RuntimeError, match='CORS_ORIGINS'):
            validate_runtime_config('production', good_secret, bad_cors)


def test_login_lockout_and_success_reset(clear_login_attempts):
    from app import models
    from app.core.security import pwd_context
    from app.database import SessionLocal
    from app.main import app

    client = TestClient(app)
    marker = uuid.uuid4().hex[:12]
    username = f'lock_{marker}'
    email = f'{username}@example.com'
    password = 'ValidPass123'

    with SessionLocal() as db:
        user = models.User(
            username=username,
            email=email,
            password_hash=pwd_context.hash(password),
            role='STUDENT',
        )
        db.add(user)
        db.commit()
        user_id = user.id

    try:
        # 4 wrong attempts then 1 right attempt resets the counter.
        for _ in range(4):
            res = client.post('/api/auth/login', json={'identifier': email, 'password': 'WrongPassword1'})
            assert res.status_code == 401
        ok = client.post('/api/auth/login', json={'identifier': email, 'password': password})
        assert ok.status_code == 200

        # 5 wrong attempts (mixing case on identifier) trigger lockout on the 6th even with right password.
        for i in range(5):
            ident = email.upper() if i % 2 else email
            res = client.post('/api/auth/login', json={'identifier': ident, 'password': 'WrongPassword1'})
            assert res.status_code == 401

        locked = client.post('/api/auth/login', json={'identifier': email, 'password': password})
        assert locked.status_code == 429
        assert locked.json()['detail'] == 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.'
    finally:
        with SessionLocal() as db:
            user = db.query(models.User).filter_by(id=user_id).first()
            if user:
                db.delete(user)
            db.commit()


def test_login_ip_limit_proxy_headers_and_purge(clear_login_attempts, monkeypatch):
    from app import models
    from app.database import SessionLocal
    from app.main import app

    client = TestClient(app)
    marker = uuid.uuid4().hex[:10]

    # Seed an old row (>1 day) to verify opportunistic purge.
    with SessionLocal() as db:
        db.add(
            models.LoginAttempt(
                identifier_key=f'stale_{marker}',
                ip='198.51.100.1',
                action='login',
                success=False,
                created_at=datetime.utcnow() - timedelta(days=2),
            )
        )
        db.commit()

    # 30 failed attempts across unique identifiers from the same IP block the 31st.
    for i in range(30):
        res = client.post(
            '/api/auth/login', json={'identifier': f'ip_{marker}_{i}@example.com', 'password': 'bad'}
        )
        assert res.status_code == 401

    with SessionLocal() as db:
        assert db.query(models.LoginAttempt).filter_by(identifier_key=f'stale_{marker}').count() == 0

    blocked = client.post(
        '/api/auth/login', json={'identifier': f'fresh_{marker}@example.com', 'password': 'bad'}
    )
    assert blocked.status_code == 429

    # Without TRUST_PROXY_HEADERS=true, proxy headers are ignored so client still maps to testclient (blocked).
    ignored_headers = client.post(
        '/api/auth/login',
        json={'identifier': f'xff_{marker}@example.com', 'password': 'bad'},
        headers={'X-Real-IP': '203.0.113.50', 'X-Forwarded-For': '203.0.113.50, 10.0.0.1'},
    )
    assert ignored_headers.status_code == 429

    # With TRUST_PROXY_HEADERS=true, X-Real-IP is tracked; a forged X-Forwarded-For changes nothing.
    monkeypatch.setenv('TRUST_PROXY_HEADERS', 'true')
    monkeypatch.setenv('LOGIN_MAX_FAILS_PER_IP', '2')
    for i in range(2):
        res = client.post(
            '/api/auth/login',
            json={'identifier': f'proxied_{marker}_{i}@example.com', 'password': 'bad'},
            headers={'X-Real-IP': '203.0.113.77', 'X-Forwarded-For': f'198.51.100.{i}, 203.0.113.77'},
        )
        assert res.status_code == 401
    proxied_blocked = client.post(
        '/api/auth/login',
        json={'identifier': f'proxied_{marker}_extra@example.com', 'password': 'bad'},
        headers={'X-Real-IP': '203.0.113.77', 'X-Forwarded-For': '198.51.100.99'},
    )
    assert proxied_blocked.status_code == 429

    # One visitor hitting the limit must not lock out everybody else behind the same proxy.
    other_visitor = client.post(
        '/api/auth/login',
        json={'identifier': f'proxied_{marker}_other@example.com', 'password': 'bad'},
        headers={'X-Real-IP': '203.0.113.78'},
    )
    assert other_visitor.status_code == 401

    # A malformed header falls back to the socket peer.
    malformed = client.post(
        '/api/auth/login',
        json={'identifier': f'proxied_{marker}_bad@example.com', 'password': 'bad'},
        headers={'X-Real-IP': 'not-an-ip'},
    )
    assert malformed.status_code == 429


def test_password_reset_request_and_otp_verify_rate_limits(clear_login_attempts, monkeypatch):
    from app import models
    from app.core.security import pwd_context
    from app.database import SessionLocal
    from app.main import app
    from app.services import otp as otp_service

    client = TestClient(app)
    monkeypatch.setattr(otp_service, 'send_otp_email', lambda *args, **kwargs: None)
    marker = uuid.uuid4().hex[:10]
    existing_email = f'reset_exist_{marker}@example.com'
    missing_email = f'reset_missing_{marker}@example.com'

    with SessionLocal() as db:
        user = models.User(
            username=f'rst_{marker}',
            email=existing_email,
            password_hash=pwd_context.hash('ValidPass123'),
            role='STUDENT',
        )
        db.add(user)
        db.commit()
        user_id = user.id

    try:
        expected_msg = {'message': 'Nếu email có tài khoản, mã OTP đã được gửi.'}
        for _ in range(5):
            r_exist = client.post('/api/auth/password-reset/request', json={'email': existing_email})
            r_miss = client.post('/api/auth/password-reset/request', json={'email': missing_email})
            assert r_exist.status_code == 202 and r_exist.json() == expected_msg
            assert r_miss.status_code == 202 and r_miss.json() == expected_msg

        # Both existing and non-existing accounts hit 429 on the 6th attempt without revealing account existence.
        r_exist_6 = client.post('/api/auth/password-reset/request', json={'email': existing_email})
        r_miss_6 = client.post('/api/auth/password-reset/request', json={'email': missing_email})
        assert r_exist_6.status_code == 429
        assert r_miss_6.status_code == 429
        assert r_exist_6.json() == r_miss_6.json()

        # OTP verify IP limit blocks after 30 failed verification attempts from the same IP.
        for i in range(30):
            res = client.post(
                '/api/auth/register/verify', json={'email': f'otp_{marker}_{i}@example.com', 'code': '000000'}
            )
            assert res.status_code == 400
        otp_ip_blocked = client.post(
            '/api/auth/register/verify', json={'email': f'otp_{marker}_31@example.com', 'code': '000000'}
        )
        assert otp_ip_blocked.status_code == 429
    finally:
        with SessionLocal() as db:
            db.query(models.EmailOtp).filter_by(email=existing_email).delete()
            user = db.query(models.User).filter_by(id=user_id).first()
            if user:
                db.delete(user)
            db.commit()


def test_password_policy_on_new_passwords_and_legacy_login(clear_login_attempts, monkeypatch):
    from app import models
    from app.core.security import create_token, pwd_context
    from app.database import SessionLocal
    from app.main import app
    from app.services import otp as otp_service

    client = TestClient(app)
    sent = []
    monkeypatch.setattr(
        otp_service, 'send_otp_email', lambda email, code, purpose: sent.append((email, code, purpose))
    )
    marker = uuid.uuid4().hex[:10]
    expected_err = 'Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số'

    # Register rejects weak passwords with 422 and custom message.
    for weak in ('abcdefgh', '12345678', 'abc1'):
        res = client.post(
            '/api/auth/register',
            json={
                'role': 'STUDENT',
                'username': f'pw_{marker}',
                'full_name': 'Weak User',
                'email': f'pw_{marker}@example.com',
                'password': weak,
            },
        )
        assert res.status_code == 422, f'{weak}: {res.text}'
        assert expected_err in res.text

    # Register accepts valid passwords ('abc12345' and seed password 'EduShift123!').
    email_ok = f'pw_ok_{marker}@example.com'
    res_ok = client.post(
        '/api/auth/register',
        json={
            'role': 'STUDENT',
            'username': f'pw_ok_{marker}',
            'full_name': 'Valid User',
            'email': email_ok,
            'password': 'abc12345',
        },
    )
    assert res_ok.status_code == 202, res_ok.text
    verify = client.post('/api/auth/register/verify', json={'email': email_ok, 'code': sent[-1][1]})
    assert verify.status_code == 201, verify.text

    # Seed password format remains valid for registration too.
    email_seed = f'pw_seed_{marker}@example.com'
    res_seed = client.post(
        '/api/auth/register',
        json={
            'role': 'EMPLOYER',
            'company_name': f'Seed Co {marker}',
            'email': email_seed,
            'password': 'EduShift123!',
        },
    )
    assert res_seed.status_code == 202, res_seed.text

    # Password reset confirm enforces new password policy.
    assert client.post('/api/auth/password-reset/request', json={'email': email_ok}).status_code == 202
    reset_code = sent[-1][1]
    for weak in ('abcdefgh', '12345678', 'abc1'):
        res_reset = client.post(
            '/api/auth/password-reset/confirm',
            json={
                'email': email_ok,
                'code': reset_code,
                'new_password': weak,
            },
        )
        assert res_reset.status_code == 422
        assert expected_err in res_reset.text
    assert (
        client.post(
            '/api/auth/password-reset/confirm',
            json={
                'email': email_ok,
                'code': reset_code,
                'new_password': 'NewValid99',
            },
        ).status_code
        == 200
    )

    # Admin user creation enforces new password policy, while legacy short password can still log in.
    with SessionLocal() as db:
        admin = models.User(
            username=f'adm_{marker}',
            email=f'adm_{marker}@example.com',
            password_hash=pwd_context.hash('AdminPass123'),
            role='ADMIN',
        )
        legacy_user = models.User(
            username=f'legacy_{marker}',
            email=f'legacy_{marker}@example.com',
            password_hash=pwd_context.hash('123456'),
            role='STUDENT',
        )
        db.add_all([admin, legacy_user])
        db.commit()
        admin_id = admin.id
        legacy_id = legacy_user.id
        admin_headers = {'Authorization': 'Bearer ' + create_token(admin)}

    created_admin_target_id = None
    try:
        for weak in ('abcdefgh', '12345678', 'abc1'):
            res_adm = client.post(
                '/api/admin/users',
                headers=admin_headers,
                json={
                    'username': f'adm_t_{marker}',
                    'email': f'adm_t_{marker}@example.com',
                    'password': weak,
                    'role': 'STUDENT',
                    'name': 'Admin Created',
                },
            )
            assert res_adm.status_code == 422
            assert expected_err in res_adm.text

        res_adm_ok = client.post(
            '/api/admin/users',
            headers=admin_headers,
            json={
                'username': f'adm_t_{marker}',
                'email': f'adm_t_{marker}@example.com',
                'password': 'abc12345',
                'role': 'STUDENT',
                'name': 'Admin Created',
            },
        )
        assert res_adm_ok.status_code == 201, res_adm_ok.text
        created_admin_target_id = res_adm_ok.json()['id']

        # Legacy short password '123456' must still be accepted by login.
        legacy_login = client.post(
            '/api/auth/login',
            json={
                'identifier': f'legacy_{marker}',
                'password': '123456',
            },
        )
        assert legacy_login.status_code == 200, legacy_login.text
    finally:
        with SessionLocal() as db:
            db.query(models.EmailOtp).filter(models.EmailOtp.email.in_([email_ok, email_seed])).delete(
                synchronize_session=False
            )
            db.query(models.AdminAudit).filter_by(actor_id=admin_id).delete(synchronize_session=False)
            for uid in (admin_id, legacy_id, created_admin_target_id):
                if uid:
                    u = db.query(models.User).filter_by(id=uid).first()
                    if u:
                        db.delete(u)
            for em in (email_ok, email_seed):
                u = db.query(models.User).filter_by(email=em).first()
                if u:
                    db.delete(u)
            db.commit()
