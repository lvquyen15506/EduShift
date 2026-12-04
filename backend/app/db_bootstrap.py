"""Bootstrap the PostgreSQL schema via Alembic with legacy database support."""

import logging
import os
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

from migrations.legacy import apply_legacy_schema

from .database import SQLALCHEMY_DATABASE_URL

logger = logging.getLogger(__name__)

BACKEND_DIR = Path(__file__).resolve().parent.parent
ALEMBIC_INI_PATH = BACKEND_DIR / 'alembic.ini'
BASELINE_REVISION = '0001_baseline'
BOOTSTRAP_LOCK_ID = 7263849102


def build_alembic_config(database_url: str) -> Config:
    """Create an Alembic Config pointing at the backend migrations directory."""
    cfg = Config(str(ALEMBIC_INI_PATH))
    cfg.set_main_option('sqlalchemy.url', database_url)
    cfg.attributes['database_url'] = database_url
    return cfg


def bootstrap_database(database_url: str | None = None) -> str:
    """Migrate an empty, legacy, or Alembic-managed database to head under an advisory lock."""
    target_url = database_url or os.getenv('DATABASE_URL') or SQLALCHEMY_DATABASE_URL
    cfg = build_alembic_config(target_url)
    engine = create_engine(target_url, pool_pre_ping=True)
    try:
        with engine.connect().execution_options(isolation_level='AUTOCOMMIT') as lock_conn:
            lock_conn.execute(text('SELECT pg_advisory_lock(:lock_id)'), {'lock_id': BOOTSTRAP_LOCK_ID})
            try:
                inspector = inspect(engine)
                has_alembic = inspector.has_table('alembic_version')
                has_users = inspector.has_table('users')

                if has_users and not has_alembic:
                    logger.info(
                        'Legacy database detected; applying frozen legacy statements and stamping baseline.'
                    )
                    apply_legacy_schema(engine)
                    command.stamp(cfg, BASELINE_REVISION)
                    command.upgrade(cfg, 'head')
                    return 'legacy'

                mode = 'managed' if has_alembic else 'empty'
                logger.info('Running Alembic upgrade head (%s database).', mode)
                command.upgrade(cfg, 'head')
                return mode
            finally:
                lock_conn.execute(text('SELECT pg_advisory_unlock(:lock_id)'), {'lock_id': BOOTSTRAP_LOCK_ID})
    finally:
        engine.dispose()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format='%(levelname)s [%(name)s] %(message)s')
    mode = bootstrap_database()
    logger.info('Database bootstrap completed (%s).', mode)


if __name__ == '__main__':
    main()
