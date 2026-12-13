"""Employer balance: prepaid credit, top-up orders and the ledger of every balance change.

Revision ID: 0006_employer_wallet
Revises: 0005_simulated_employer
Create Date: 2026-12-13 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0006_employer_wallet'
down_revision: str | Sequence[str] | None = '0005_simulated_employer'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        'employers', sa.Column('balance', sa.Integer(), nullable=False, server_default=sa.text('0'))
    )
    op.create_check_constraint('ck_employers_balance_not_negative', 'employers', 'balance >= 0')
    op.add_column(
        'employer_payments',
        sa.Column('kind', sa.String(length=20), nullable=False, server_default='PLAN'),
    )
    op.alter_column(
        'employer_payments', 'plan_id', existing_type=postgresql.UUID(as_uuid=True), nullable=True
    )
    op.create_check_constraint(
        'ck_employer_payments_plan_kind',
        'employer_payments',
        "(kind = 'PLAN' AND plan_id IS NOT NULL) OR (kind = 'TOPUP' AND plan_id IS NULL)",
    )
    op.create_table(
        'wallet_transactions',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            'employer_id',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('employers.user_id', ondelete='CASCADE'),
            nullable=False,
        ),
        sa.Column('kind', sa.String(length=20), nullable=False),
        sa.Column('amount', sa.Integer(), nullable=False),
        sa.Column('balance_after', sa.Integer(), nullable=False),
        sa.Column(
            'payment_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('employer_payments.id'), nullable=True
        ),
        sa.Column('actor_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('users.id'), nullable=True),
        sa.Column('note', sa.String(length=500), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
    )
    op.create_index(
        'ix_wallet_transactions_employer_created', 'wallet_transactions', ['employer_id', 'created_at']
    )


def downgrade() -> None:
    op.drop_index('ix_wallet_transactions_employer_created', table_name='wallet_transactions')
    op.drop_table('wallet_transactions')
    op.drop_constraint('ck_employer_payments_plan_kind', 'employer_payments', type_='check')
    op.execute("DELETE FROM employer_payments WHERE kind = 'TOPUP'")
    op.alter_column(
        'employer_payments', 'plan_id', existing_type=postgresql.UUID(as_uuid=True), nullable=False
    )
    op.drop_column('employer_payments', 'kind')
    op.drop_constraint('ck_employers_balance_not_negative', 'employers', type_='check')
    op.drop_column('employers', 'balance')
