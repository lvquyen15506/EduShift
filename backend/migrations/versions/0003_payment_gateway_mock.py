"""Payment gateway fields: provider, order code, method, expiry, revoke audit.

Also renames the terminal status SUCCESS to SUCCEEDED.

Revision ID: 0003_payment_gateway_mock
Revises: 0002_avatar_key
Create Date: 2026-12-07 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0003_payment_gateway_mock'
down_revision: str | Sequence[str] | None = '0002_avatar_key'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        'employer_payments',
        sa.Column('provider', sa.String(length=20), server_default='MOCK', nullable=False),
    )
    op.add_column('employer_payments', sa.Column('provider_ref', sa.String(length=100), nullable=True))
    op.add_column('employer_payments', sa.Column('method', sa.String(length=20), nullable=True))
    op.add_column('employer_payments', sa.Column('expires_at', sa.DateTime(), nullable=True))
    op.add_column('employer_payments', sa.Column('revoked_at', sa.DateTime(), nullable=True))
    op.add_column('employer_payments', sa.Column('revoked_by', postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column('employer_payments', sa.Column('revoke_reason', sa.String(length=500), nullable=True))
    op.create_foreign_key(
        'fk_employer_payments_revoked_by_users', 'employer_payments', 'users', ['revoked_by'], ['id']
    )
    op.create_index(
        'ix_employer_payments_employer_created', 'employer_payments', ['employer_id', 'created_at']
    )
    op.execute("UPDATE employer_payments SET status = 'SUCCEEDED' WHERE status = 'SUCCESS'")
    op.execute(
        "UPDATE employer_payments SET expires_at = created_at + interval '15 minutes' "
        "WHERE status = 'PENDING'"
    )


def downgrade() -> None:
    op.execute("UPDATE employer_payments SET status = 'SUCCESS' WHERE status = 'SUCCEEDED'")
    op.drop_index('ix_employer_payments_employer_created', table_name='employer_payments')
    op.drop_constraint('fk_employer_payments_revoked_by_users', 'employer_payments', type_='foreignkey')
    for column in (
        'revoke_reason',
        'revoked_by',
        'revoked_at',
        'expires_at',
        'method',
        'provider_ref',
        'provider',
    ):
        op.drop_column('employer_payments', column)
