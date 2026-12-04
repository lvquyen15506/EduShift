"""EduShift FastAPI application entry point and router registration."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .core.config import ALGORITHM, SECRET_KEY, cors_origins, validate_runtime_config
from .core.security import create_token, pwd_context
from .db_migrations import init_database, migrate_schema
from .routers import (
    admin,
    applications,
    auth,
    chat,
    employers,
    notifications,
    plans_payments,
    profile,
    public,
    schedules,
    shifts,
    students,
)
from .services.notifications import build_notification

init_database()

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
)

for router in (
    public.router,
    auth.router,
    profile.router,
    employers.router,
    students.router,
    schedules.router,
    admin.router,
    plans_payments.router,
    shifts.router,
    chat.router,
    applications.router,
    notifications.router,
):
    app.include_router(router)

# Explicit re-exports kept for backwards compatibility with scripts and legacy imports.
__all__ = [
    'ALGORITHM',
    'SECRET_KEY',
    'app',
    'build_notification',
    'create_token',
    'migrate_schema',
    'pwd_context',
    'validate_runtime_config',
]
