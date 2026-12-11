"""Mark employers that only exist for demos, so students can always tell them apart.

Revision ID: 0005_simulated_employer
Revises: 0004_employer_tax_code
Create Date: 2026-12-11 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0005_simulated_employer'
down_revision: str | Sequence[str] | None = '0004_employer_tax_code'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        'employers',
        sa.Column('is_simulated', sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column('employers', 'is_simulated')
