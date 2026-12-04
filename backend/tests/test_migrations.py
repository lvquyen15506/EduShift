"""Alembic bootstrap: fresh, legacy (pre-Alembic) and already-managed databases."""

import uuid

import pytest
from alembic import command
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url

from app.database import SQLALCHEMY_DATABASE_URL
from app.db_bootstrap import bootstrap_database, build_alembic_config


@pytest.fixture
def scratch_database_url():
    """Create an empty throwaway database next to the test database and drop it afterwards."""
    name = 'edushift_mig_' + uuid.uuid4().hex[:10]
    admin_url = make_url(SQLALCHEMY_DATABASE_URL).set(database='postgres')
    admin = create_engine(admin_url, isolation_level='AUTOCOMMIT')
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE {name}'))
    try:
        yield make_url(SQLALCHEMY_DATABASE_URL).set(database=name).render_as_string(hide_password=False)
    finally:
        with admin.connect() as conn:
            conn.execute(text(f'DROP DATABASE IF EXISTS {name} WITH (FORCE)'))
        admin.dispose()


def head_revision(url: str) -> str:
    return ScriptDirectory.from_config(build_alembic_config(url)).get_current_head()


def current_revision(url: str) -> str:
    engine = create_engine(url)
    try:
        with engine.connect() as conn:
            return conn.execute(text('SELECT version_num FROM alembic_version')).scalar_one()
    finally:
        engine.dispose()


def test_fresh_database_upgrades_to_head_and_matches_models(scratch_database_url):
    assert bootstrap_database(scratch_database_url) == 'empty'
    assert current_revision(scratch_database_url) == head_revision(scratch_database_url)
    # Raises if the models declare anything the migrations do not create.
    command.check(build_alembic_config(scratch_database_url))


def test_legacy_database_is_completed_and_stamped(scratch_database_url):
    # Simulate an old pre-Alembic database: the baseline schema without the
    # alembic_version table, missing columns and tables that later versions of
    # migrate_schema() added.
    command.upgrade(build_alembic_config(scratch_database_url), '0001_baseline')
    engine = create_engine(scratch_database_url)
    try:
        with engine.begin() as conn:
            conn.execute(text('DROP TABLE alembic_version'))
            conn.execute(text('DROP TABLE refresh_tokens'))
            conn.execute(text('DROP TABLE login_attempts'))
            conn.execute(text('ALTER TABLE users DROP COLUMN token_version'))
            conn.execute(text('ALTER TABLE applications DROP COLUMN cancellation_reason'))
    finally:
        engine.dispose()

    assert bootstrap_database(scratch_database_url) == 'legacy'
    assert current_revision(scratch_database_url) == head_revision(scratch_database_url)

    engine = create_engine(scratch_database_url)
    try:
        inspector = inspect(engine)
        assert inspector.has_table('refresh_tokens')
        assert inspector.has_table('login_attempts')
        assert 'token_version' in {c['name'] for c in inspector.get_columns('users')}
        assert 'cancellation_reason' in {c['name'] for c in inspector.get_columns('applications')}
    finally:
        engine.dispose()
    command.check(build_alembic_config(scratch_database_url))

    # A second start is a normal managed upgrade and changes nothing.
    assert bootstrap_database(scratch_database_url) == 'managed'
