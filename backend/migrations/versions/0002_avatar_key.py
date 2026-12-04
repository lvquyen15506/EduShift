"""Store avatars as files: add users.avatar_key.

users.avatar_data stays for now; run `python -m app.scripts.migrate_avatars`
after deploying, then a later revision can drop the column.

Revision ID: 0002_avatar_key
Revises: 0001_baseline
Create Date: 2026-12-04 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0002_avatar_key'
down_revision: str | Sequence[str] | None = '0001_baseline'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('users', sa.Column('avatar_key', sa.String(length=200), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'avatar_key')
