"""EduShift FastAPI application entry point and router registration."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .core.config import ALGORITHM, APP_ENV, SECRET_KEY, cors_origins, validate_runtime_config
from .core.logging import configure_logging, init_sentry
from .core.middleware import RequestContextMiddleware
from .core.security import create_token, pwd_context
from .routers import (
    account,
    admin,
    admin_payments,
    applications,
    auth,
    chat,
    employers,
    media,
    notifications,
    plans_payments,
    profile,
    public,
    schedules,
    shifts,
    students,
)
from .services.notifications import build_notification

configure_logging(APP_ENV)
init_sentry()

app = FastAPI(
    title='EduShift API',
    version='1.0.0',
    description='API kết nối việc làm part-time theo lịch học',
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
    expose_headers=['X-Request-ID', 'X-Total-Count'],
)
# Added last so it is outermost: every response, including CORS preflights and 500s, gets a request id.
app.add_middleware(RequestContextMiddleware)

for router in (
    public.router,
    auth.router,
    account.router,
    profile.router,
    employers.router,
    students.router,
    schedules.router,
    admin.router,
    admin_payments.router,
    plans_payments.router,
    shifts.router,
    chat.router,
    applications.router,
    notifications.router,
    media.router,
):
    app.include_router(router)


# Explicit re-exports kept for backwards compatibility with scripts and legacy imports.
__all__ = [
    'ALGORITHM',
    'SECRET_KEY',
    'app',
    'build_notification',
    'create_token',
    'pwd_context',
    'validate_runtime_config',
]
