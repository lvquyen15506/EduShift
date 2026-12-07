"""Structured logging setup: JSON or text logs on stdout, request-id context, optional Sentry."""

import json
import logging
import os
import sys
from contextvars import ContextVar
from datetime import UTC, datetime

request_id_var: ContextVar[str | None] = ContextVar('request_id', default=None)

# Only these extra record attributes are copied into the JSON line (an allow-list keeps secrets out).
_EXTRA_FIELDS = ('method', 'path', 'status', 'duration_ms', 'user_id')


def _utc_iso(created: float) -> str:
    return datetime.fromtimestamp(created, tz=UTC).isoformat(timespec='milliseconds')


class JsonFormatter(logging.Formatter):
    """Render each record as one JSON object per line."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict = {
            'ts': _utc_iso(record.created),
            'level': record.levelname,
            'logger': record.name,
            'request_id': request_id_var.get(),
            'message': record.getMessage(),
        }
        for field in _EXTRA_FIELDS:
            if hasattr(record, field):
                payload[field] = getattr(record, field)
        if record.exc_info:
            payload['exception'] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False, default=str)


class TextFormatter(logging.Formatter):
    """Human readable format for local development."""

    def format(self, record: logging.LogRecord) -> str:
        rid = request_id_var.get()
        record.request_id_tag = f' [{rid}]' if rid else ''
        return super().format(record)


def resolve_log_format(app_env: str, raw: str | None = None) -> str:
    """LOG_FORMAT=json|text; default json in production, text otherwise."""
    value = (os.getenv('LOG_FORMAT') if raw is None else raw) or ''
    value = value.strip().lower()
    if value in ('json', 'text'):
        return value
    return 'json' if app_env == 'production' else 'text'


def resolve_log_level(raw: str | None = None) -> int:
    name = ((os.getenv('LOG_LEVEL') if raw is None else raw) or 'INFO').strip().upper()
    level = logging.getLevelName(name)
    return level if isinstance(level, int) else logging.INFO


def configure_logging(app_env: str) -> None:
    """Install a single stdout handler on the root logger (idempotent)."""
    handler = logging.StreamHandler(sys.stdout)
    if resolve_log_format(app_env) == 'json':
        handler.setFormatter(JsonFormatter())
    else:
        handler.setFormatter(
            TextFormatter('%(asctime)s %(levelname)s %(name)s%(request_id_tag)s %(message)s')
        )
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(resolve_log_level())
    # uvicorn's access log carries query strings; our request middleware logs one safe line instead.
    for name in ('uvicorn', 'uvicorn.error'):
        logging.getLogger(name).handlers = []
        logging.getLogger(name).propagate = True
    access = logging.getLogger('uvicorn.access')
    access.handlers = []
    access.propagate = False


def init_sentry() -> bool:
    """Enable Sentry only when SENTRY_DSN is set. Returns True when initialised."""
    dsn = (os.getenv('SENTRY_DSN') or '').strip()
    if not dsn:
        return False
    import sentry_sdk
    from sentry_sdk.integrations.fastapi import FastApiIntegration
    from sentry_sdk.integrations.starlette import StarletteIntegration

    sentry_sdk.init(
        dsn=dsn,
        environment=os.getenv('APP_ENV', 'development'),
        traces_sample_rate=float(os.getenv('SENTRY_TRACES_SAMPLE_RATE', '0') or '0'),
        send_default_pii=False,
        integrations=[StarletteIntegration(), FastApiIntegration()],
    )
    return True


def capture_exception(exc: BaseException) -> None:
    """Forward to Sentry if it was initialised; no-op otherwise."""
    if 'sentry_sdk' not in sys.modules:
        return
    import sentry_sdk

    sentry_sdk.capture_exception(exc)
