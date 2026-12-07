"""Request-id + access-log ASGI middleware."""

import logging
import re
import time
import uuid

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .logging import capture_exception, request_id_var
from .security import decode_access_token

logger = logging.getLogger('edushift.request')
_SAFE_REQUEST_ID = re.compile(r'^[A-Za-z0-9._-]{8,64}$')
_QUIET_PATHS = {'/api/health'}


def sanitize_request_id(raw: str | None) -> str:
    """Accept a sane incoming id, otherwise generate one."""
    if raw and _SAFE_REQUEST_ID.match(raw):
        return raw
    return uuid.uuid4().hex


def _header(scope: Scope, name: bytes) -> str | None:
    for key, value in scope['headers']:
        if key == name:
            return value.decode('latin-1')
    return None


def _user_id_from_headers(scope: Scope) -> str | None:
    """Best-effort user id from a valid bearer token; never logs the token itself."""
    auth = _header(scope, b'authorization')
    if not auth or not auth.lower().startswith('bearer '):
        return None
    try:
        sub = decode_access_token(auth[7:].strip()).get('sub')
    except Exception:
        return None
    return str(sub) if sub else None


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope['type'] != 'http':
            await self.app(scope, receive, send)
            return

        request_id = sanitize_request_id(_header(scope, b'x-request-id'))
        token = request_id_var.set(request_id)
        started = time.perf_counter()
        state = {'status': 500, 'started': False}

        async def send_wrapper(message: Message) -> None:
            if message['type'] == 'http.response.start':
                state['status'] = message['status']
                state['started'] = True
                headers = [(k, v) for k, v in message.get('headers', []) if k.lower() != b'x-request-id']
                headers.append((b'x-request-id', request_id.encode('latin-1')))
                message = {**message, 'headers': headers}
            await send(message)

        try:
            try:
                await self.app(scope, receive, send_wrapper)
            except Exception as exc:
                logger.error('Unhandled exception: %s %s', scope['method'], scope['path'], exc_info=exc)
                capture_exception(exc)
                if state['started']:
                    raise
                state['status'] = 500
                response = JSONResponse(
                    {'detail': 'Lỗi hệ thống, vui lòng thử lại sau', 'request_id': request_id},
                    status_code=500,
                )
                await response(scope, receive, send_wrapper)
        finally:
            self._log_request(scope, state['status'], started)
            request_id_var.reset(token)

    @staticmethod
    def _log_request(scope: Scope, status: int, started: float) -> None:
        level = logging.ERROR if status >= 500 else logging.INFO
        if scope['path'] in _QUIET_PATHS and status < 400:
            level = logging.DEBUG
        logger.log(
            level,
            'request',
            extra={
                'method': scope['method'],
                'path': scope['path'],
                'status': status,
                'duration_ms': round((time.perf_counter() - started) * 1000, 1),
                'user_id': _user_id_from_headers(scope),
            },
        )
