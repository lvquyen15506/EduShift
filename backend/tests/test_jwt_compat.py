"""Access tokens issued before the python-jose -> PyJWT switch must keep working."""

import base64
import hashlib
import hmac
import json
import uuid
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.core.config import SECRET_KEY
from app.main import app


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()


def legacy_hs256_token(claims: dict) -> str:
    """Byte layout python-jose produced: {"alg":"HS256","typ":"JWT"} header, compact JSON."""
    header = b64url(json.dumps({'alg': 'HS256', 'typ': 'JWT'}, separators=(',', ':')).encode())
    payload = b64url(json.dumps(claims, separators=(',', ':')).encode())
    signature = hmac.new(SECRET_KEY.encode(), f'{header}.{payload}'.encode(), hashlib.sha256).digest()
    return f'{header}.{payload}.{b64url(signature)}'


def test_token_in_legacy_layout_is_accepted(verified_register):
    client = TestClient(app)
    name = 'jwtcompat_' + uuid.uuid4().hex[:8]
    registered = verified_register(
        client, {'role': 'STUDENT', 'username': name, 'full_name': 'JWT Compat', 'password': 'TestPass123!'}
    )
    assert registered.status_code == 201, registered.text
    user_id = registered.json()['user_id']
    exp = int((datetime.now(UTC) + timedelta(minutes=5)).timestamp())
    token = legacy_hs256_token({'sub': user_id, 'role': 'STUDENT', 'tv': 0, 'exp': exp, 'type': 'access'})

    response = client.get('/api/auth/me', headers={'Authorization': 'Bearer ' + token})
    assert response.status_code == 200, response.text
    assert response.json()['id'] == user_id

    tampered = token[:-2] + ('AA' if not token.endswith('AA') else 'BB')
    assert client.get('/api/auth/me', headers={'Authorization': 'Bearer ' + tampered}).status_code == 401
    none_alg = b64url(b'{"alg":"none","typ":"JWT"}') + '.' + token.split('.')[1] + '.'
    assert client.get('/api/auth/me', headers={'Authorization': 'Bearer ' + none_alg}).status_code == 401
