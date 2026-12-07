"""Structured logging and X-Request-ID behaviour."""

import io
import json
import logging
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.logging import JsonFormatter, resolve_log_format, resolve_log_level
from app.core.middleware import RequestContextMiddleware
from app.core.security import create_token
from app.main import app as main_app


@pytest.fixture
def log_stream():
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    logger = logging.getLogger('edushift.request')
    logger.addHandler(handler)
    logger.setLevel(logging.DEBUG)
    yield stream
    logger.removeHandler(handler)


def _lines(stream):
    return [json.loads(line) for line in stream.getvalue().splitlines() if line.strip()]


@pytest.fixture
def small_app():
    app = FastAPI()
    app.add_middleware(RequestContextMiddleware)

    @app.get('/ok')
    def ok():
        return {'ok': True}

    @app.get('/boom')
    def boom():
        raise RuntimeError('kaboom')

    return app


def test_request_id_generated_when_missing():
    with TestClient(main_app) as client:
        response = client.get('/api/health')
    assert len(response.headers['x-request-id']) == 32


def test_request_id_echoed_when_sane():
    with TestClient(main_app) as client:
        response = client.get('/api/health', headers={'X-Request-ID': 'abc-123_XYZ.456'})
    assert response.headers['x-request-id'] == 'abc-123_XYZ.456'


@pytest.mark.parametrize('bad', ['short', 'x' * 65, 'has space in it!', 'semi;colon;value'])
def test_request_id_replaced_when_unsafe(bad):
    with TestClient(main_app) as client:
        response = client.get('/api/health', headers={'X-Request-ID': bad})
    assert response.headers['x-request-id'] != bad
    assert len(response.headers['x-request-id']) == 32


def test_json_log_line_shape_and_no_secrets(small_app, log_stream):
    token = create_token(
        SimpleNamespace(id='11111111-1111-1111-1111-111111111111', role='STUDENT', token_version=1)
    )
    with TestClient(small_app) as client:
        response = client.get(
            '/ok?token=SECRETQUERY&password=hunter2',
            headers={'Authorization': f'Bearer {token}', 'X-Request-ID': 'req-id-0001'},
        )
    assert response.status_code == 200
    (entry,) = _lines(log_stream)
    assert set(entry) >= {'ts', 'level', 'request_id', 'method', 'path', 'status', 'duration_ms', 'user_id'}
    assert entry['request_id'] == 'req-id-0001'
    assert (entry['method'], entry['path'], entry['status']) == ('GET', '/ok', 200)
    assert entry['user_id'] == '11111111-1111-1111-1111-111111111111'
    raw = log_stream.getvalue()
    for secret in ('SECRETQUERY', 'hunter2', token):
        assert secret not in raw


def test_unauthenticated_request_has_null_user(small_app, log_stream):
    with TestClient(small_app) as client:
        client.get('/ok', headers={'Authorization': 'Bearer not-a-real-token'})
    (entry,) = _lines(log_stream)
    assert entry['user_id'] is None
    assert 'not-a-real-token' not in log_stream.getvalue()


def test_unhandled_exception_returns_500_with_request_id(small_app, log_stream):
    with TestClient(small_app, raise_server_exceptions=False) as client:
        response = client.get('/boom', headers={'X-Request-ID': 'req-id-boom1'})
    assert response.status_code == 500
    assert response.headers['x-request-id'] == 'req-id-boom1'
    assert response.json()['request_id'] == 'req-id-boom1'
    entries = _lines(log_stream)
    error = next(e for e in entries if e['message'].startswith('Unhandled exception'))
    assert error['request_id'] == 'req-id-boom1'
    assert 'kaboom' in error['exception']
    assert entries[-1]['status'] == 500


def test_log_format_and_level_defaults():
    assert resolve_log_format('production', '') == 'json'
    assert resolve_log_format('development', '') == 'text'
    assert resolve_log_format('production', 'text') == 'text'
    assert resolve_log_format('development', 'JSON') == 'json'
    assert resolve_log_level('debug') == logging.DEBUG
    assert resolve_log_level('nonsense') == logging.INFO
    assert resolve_log_level('') == logging.INFO
