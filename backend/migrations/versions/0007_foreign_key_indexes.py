"""Indexes for the lookups every employer and student page makes.

Shifts by employer, applications by shift and schedules by student were full table scans; with a
few hundred students and a semester of classes the employer dashboard took seconds.

Revision ID: 0007_foreign_key_indexes
Revises: 0006_employer_wallet
Create Date: 2026-12-13 12:00:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = '0007_foreign_key_indexes'
down_revision: str | Sequence[str] | None = '0006_employer_wallet'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Older databases get these from create_all() in the legacy path, so creation must tolerate them.
INDEXES = [
    ('ix_shifts_employer_created', 'shifts', ['employer_id', 'created_at']),
    ('ix_applications_shift_status', 'applications', ['shift_id', 'status']),
    ('ix_schedules_student_start', 'schedules', ['student_id', 'start_time']),
]


def upgrade() -> None:
    for name, table, columns in INDEXES:
        op.create_index(name, table, columns, if_not_exists=True)


def downgrade() -> None:
    for name, table, _ in reversed(INDEXES):
        op.drop_index(name, table_name=table, if_exists=True)
