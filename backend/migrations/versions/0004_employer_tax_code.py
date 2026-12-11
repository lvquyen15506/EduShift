"""Keep the tax code of employers so an admin can check the business before approving it.

Revision ID: 0004_employer_tax_code
Revises: 0003_payment_gateway_mock
Create Date: 2026-12-11 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0004_employer_tax_code'
down_revision: str | Sequence[str] | None = '0003_payment_gateway_mock'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('employers', sa.Column('tax_code', sa.String(length=14), nullable=True))


def downgrade() -> None:
    op.drop_column('employers', 'tax_code')
