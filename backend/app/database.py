import os

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

SQLALCHEMY_DATABASE_URL = os.getenv(
    'DATABASE_URL', 'postgresql+psycopg://postgres:postgres@localhost:5432/edushift'
)
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    pool_pre_ping=True,
    pool_size=int(os.getenv('DB_POOL_SIZE', '10')),
    max_overflow=int(os.getenv('DB_MAX_OVERFLOW', '20')),
    pool_timeout=float(os.getenv('DB_POOL_TIMEOUT', '10')),
    pool_recycle=1800,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


async def get_db():
    """Request-scoped session.

    Async on purpose: setup and cleanup run on the event loop instead of the worker
    thread pool. A sync generator's cleanup needs a free pool thread; under load, when
    a client disconnects while every thread is busy, that cleanup was cancelled and the
    connection leaked "idle in transaction" until the pool was exhausted for good.
    Creating a Session does no I/O, and close() only returns the connection to the pool.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
