"""Create test accounts through email verification."""

import uuid

import pytest


@pytest.fixture(scope='session', autouse=True)
def migrated_database():
    """Build the test schema the same way production does: Alembic via the bootstrap."""
    from app.db_bootstrap import bootstrap_database

    bootstrap_database()


@pytest.fixture
def verified_register(monkeypatch):
    def create(client, body):
        from app.services import otp as otp_service

        sent = []
        monkeypatch.setattr(
            otp_service, 'send_otp_email', lambda email, code, purpose: sent.append((email, code, purpose))
        )
        payload = dict(body)
        payload.setdefault('email', (payload.get('username') or uuid.uuid4().hex) + '@example.com')
        requested = client.post('/api/auth/register', json=payload)
        assert requested.status_code == 202, requested.text
        assert len(sent) == 1 and sent[0][0] == payload['email'].lower() and sent[0][2] == 'REGISTER'
        return client.post('/api/auth/register/verify', json={'email': payload['email'], 'code': sent[0][1]})

    return create


@pytest.fixture(autouse=True)
def fresh_public_cache():
    from app.core import public_cache

    public_cache.clear()
    yield
