"""Baseline schema matching create_all + legacy migrate_schema.

Revision ID: 0001_baseline
Revises:
Create Date: 2026-12-04 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = '0001_baseline'
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'email_otps',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('email', sa.String(length=255), nullable=False),
        sa.Column('purpose', sa.String(length=20), nullable=False),
        sa.Column('code_hash', sa.String(length=64), nullable=False),
        sa.Column('payload', sa.Text(), nullable=True),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('requested_at', sa.DateTime(), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('email', 'purpose', name='uq_email_otp_purpose'),
    )
    op.create_index(op.f('ix_email_otps_email'), 'email_otps', ['email'], unique=False)

    op.create_table(
        'employer_plans',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('code', sa.String(length=40), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('post_limit', sa.Integer(), nullable=True),
        sa.Column('price', sa.Integer(), nullable=False),
        sa.Column('duration_days', sa.Integer(), nullable=True),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('code'),
    )

    op.create_table(
        'login_attempts',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('identifier_key', sa.String(length=255), nullable=False),
        sa.Column('ip', sa.String(length=64), nullable=False),
        sa.Column('action', sa.String(length=32), nullable=False),
        sa.Column('success', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_login_attempts_created_at', 'login_attempts', ['created_at'], unique=False)
    op.create_index(
        'ix_login_attempts_identifier_created',
        'login_attempts',
        ['identifier_key', 'created_at'],
        unique=False,
    )
    op.create_index('ix_login_attempts_ip_created', 'login_attempts', ['ip', 'created_at'], unique=False)

    op.create_table(
        'notification_policies',
        sa.Column('kind', sa.String(length=30), nullable=False),
        sa.Column('title_template', sa.String(length=220), nullable=False),
        sa.Column('body_template', sa.Text(), nullable=False),
        sa.Column('in_app_enabled', sa.Boolean(), nullable=False),
        sa.Column('email_enabled', sa.Boolean(), nullable=False),
        sa.Column('push_enabled', sa.Boolean(), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('kind'),
    )

    op.create_table(
        'system_settings',
        sa.Column('key', sa.String(length=120), nullable=False),
        sa.Column('value', sa.Text(), nullable=False),
        sa.Column('group_name', sa.String(length=40), nullable=False),
        sa.Column('is_public', sa.Boolean(), nullable=False),
        sa.Column(
            'updated_at',
            sa.DateTime(),
            server_default=sa.text('CURRENT_TIMESTAMP'),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint('key'),
    )

    op.create_table(
        'users',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('username', sa.String(length=80), nullable=True),
        sa.Column('email', sa.String(length=255), nullable=True),
        sa.Column('password_hash', sa.String(length=255), nullable=False),
        sa.Column('role', sa.String(length=20), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False),
        sa.Column('deleted_at', sa.DateTime(), nullable=True),
        sa.Column('token_version', sa.Integer(), server_default='0', nullable=False),
        sa.Column('avatar_data', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_users_email'), 'users', ['email'], unique=True)
    op.create_index(op.f('ix_users_username'), 'users', ['username'], unique=True)

    op.create_table(
        'admin_audit',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('actor_id', sa.UUID(), nullable=False),
        sa.Column('action', sa.String(length=100), nullable=False),
        sa.Column('target_id', sa.String(length=100), nullable=False),
        sa.Column('detail', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['actor_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )

    op.create_table(
        'chat_messages',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('role', sa.String(length=20), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_chat_messages_user_id'), 'chat_messages', ['user_id'], unique=False)

    op.create_table(
        'employers',
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('company_name', sa.String(length=200), nullable=False),
        sa.Column('address', sa.String(length=300), nullable=True),
        sa.Column('phone', sa.String(length=30), nullable=True),
        sa.Column('is_verified', sa.Boolean(), nullable=True),
        sa.Column('average_rating', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id'),
    )

    op.create_table(
        'notifications',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('shift_id', sa.UUID(), nullable=True),
        sa.Column('title', sa.String(length=220), nullable=False),
        sa.Column('body', sa.Text(), nullable=False),
        sa.Column('kind', sa.String(length=30), nullable=True),
        sa.Column('template_version', sa.Integer(), nullable=False),
        sa.Column('in_app_enabled', sa.Boolean(), nullable=False),
        sa.Column('email_enabled', sa.Boolean(), nullable=False),
        sa.Column('push_enabled', sa.Boolean(), nullable=False),
        sa.Column('email_attempts', sa.Integer(), nullable=False),
        sa.Column('email_next_attempt_at', sa.DateTime(), nullable=True),
        sa.Column('email_sent_at', sa.DateTime(), nullable=True),
        sa.Column('is_read', sa.Boolean(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('push_attempts', sa.Integer(), nullable=False),
        sa.Column('push_next_attempt_at', sa.DateTime(), nullable=True),
        sa.Column('push_sent_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )

    op.create_table(
        'push_tokens',
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('token', sa.String(length=250), nullable=False),
        sa.Column('platform', sa.String(length=20), nullable=False),
        sa.Column('registered_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id'),
        sa.UniqueConstraint('token'),
    )

    op.create_table(
        'refresh_tokens',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('token_hash', sa.String(length=64), nullable=False),
        sa.Column('family_id', sa.UUID(), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('revoked_at', sa.DateTime(), nullable=True),
        sa.Column('rotated_at', sa.DateTime(), nullable=True),
        sa.Column('user_agent', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('token_hash'),
    )
    op.create_index(op.f('ix_refresh_tokens_family_id'), 'refresh_tokens', ['family_id'], unique=False)
    op.create_index(op.f('ix_refresh_tokens_user_id'), 'refresh_tokens', ['user_id'], unique=False)

    op.create_table(
        'students',
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('full_name', sa.String(length=150), nullable=False),
        sa.Column('phone', sa.String(length=30), nullable=True),
        sa.Column('university', sa.String(length=200), nullable=True),
        sa.Column('major', sa.String(length=200), nullable=True),
        sa.Column('skills', sa.Text(), nullable=True),
        sa.Column('average_rating', sa.Float(), nullable=True),
        sa.Column('latitude', sa.Float(), nullable=True),
        sa.Column('longitude', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id'),
    )

    op.create_table(
        'employer_follows',
        sa.Column('student_id', sa.UUID(), nullable=False),
        sa.Column('employer_id', sa.UUID(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['employer_id'], ['employers.user_id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['student_id'], ['students.user_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('student_id', 'employer_id'),
    )

    op.create_table(
        'employer_payments',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('employer_id', sa.UUID(), nullable=False),
        sa.Column('plan_id', sa.UUID(), nullable=False),
        sa.Column('amount', sa.Integer(), nullable=False),
        sa.Column('post_limit', sa.Integer(), nullable=True),
        sa.Column('duration_days', sa.Integer(), nullable=False),
        sa.Column('plan_name', sa.String(length=120), nullable=False),
        sa.Column('provider_event_id', sa.String(length=100), nullable=True),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('confirmed_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['employer_id'], ['employers.user_id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['plan_id'], ['employer_plans.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('provider_event_id'),
    )

    op.create_table(
        'employer_subscriptions',
        sa.Column('employer_id', sa.UUID(), nullable=False),
        sa.Column('plan_id', sa.UUID(), nullable=False),
        sa.Column('posts_used', sa.Integer(), nullable=False),
        sa.Column('free_posts_used', sa.Integer(), nullable=False),
        sa.Column('purchased_post_limit', sa.Integer(), nullable=True),
        sa.Column('purchased_name', sa.String(length=120), nullable=True),
        sa.Column('purchased_price', sa.Integer(), nullable=True),
        sa.Column('started_at', sa.DateTime(), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['employer_id'], ['employers.user_id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['plan_id'], ['employer_plans.id']),
        sa.PrimaryKeyConstraint('employer_id'),
    )

    op.create_table(
        'shifts',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('employer_id', sa.UUID(), nullable=False),
        sa.Column('title', sa.String(length=200), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('location', sa.String(length=300), nullable=False),
        sa.Column('start_time', sa.DateTime(), nullable=False),
        sa.Column('end_time', sa.DateTime(), nullable=False),
        sa.Column('hourly_rate', sa.Float(), nullable=True),
        sa.Column('required_workers', sa.Integer(), nullable=True),
        sa.Column('required_skills', sa.Text(), nullable=True),
        sa.Column('latitude', sa.Float(), nullable=True),
        sa.Column('longitude', sa.Float(), nullable=True),
        sa.Column('status', sa.String(length=20), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['employer_id'], ['employers.user_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )

    op.create_table(
        'applications',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('student_id', sa.UUID(), nullable=False),
        sa.Column('shift_id', sa.UUID(), nullable=False),
        sa.Column('match_score', sa.Float(), nullable=True),
        sa.Column('match_reasons', sa.Text(), nullable=True),
        sa.Column('status', sa.String(length=20), nullable=True),
        sa.Column('applied_at', sa.DateTime(), nullable=False),
        sa.Column('checked_in_at', sa.DateTime(), nullable=True),
        sa.Column('checked_out_at', sa.DateTime(), nullable=True),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
        sa.Column('cancellation_reason', sa.Text(), nullable=True),
        sa.Column('cancellation_requested_by', sa.String(length=20), nullable=True),
        sa.Column('cancellation_requested_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['shift_id'], ['shifts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['student_id'], ['students.user_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('student_id', 'shift_id', name='uq_application_student_shift'),
    )

    op.create_table(
        'reviews',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('application_id', sa.UUID(), nullable=False),
        sa.Column('reviewer_role', sa.String(length=20), nullable=False),
        sa.Column('rating', sa.Integer(), nullable=False),
        sa.Column('comment', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['application_id'], ['applications.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('application_id', 'reviewer_role', name='uq_review_application_role'),
    )

    op.create_table(
        'schedules',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('student_id', sa.UUID(), nullable=False),
        sa.Column('start_time', sa.DateTime(), nullable=False),
        sa.Column('end_time', sa.DateTime(), nullable=False),
        sa.Column('title', sa.String(length=200), nullable=True),
        sa.Column('type', sa.String(length=20), nullable=False),
        sa.Column('source', sa.String(length=20), nullable=False),
        sa.Column('application_id', sa.UUID(), nullable=True),
        sa.ForeignKeyConstraint(['application_id'], ['applications.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['student_id'], ['students.user_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('application_id'),
    )
    op.create_index('uq_schedules_application_id', 'schedules', ['application_id'], unique=True)

    # Seed baseline reference rows required on fresh databases.
    op.execute(
        """
        INSERT INTO system_settings (key, value, group_name, is_public) VALUES
            ('brand_name', 'EduShift', 'branding', TRUE),
            ('brand_tagline', 'Đúng người, đúng ca', 'branding', TRUE),
            ('brand_logo_url', '', 'branding', TRUE),
            ('brand_primary_color', '#B10E6B', 'branding', TRUE),
            ('seo_title', 'EduShift · Đúng người, đúng ca', 'seo', TRUE),
            ('seo_description', 'Nền tảng kết nối việc làm part-time theo lịch học.', 'seo', TRUE),
            ('seo_keywords', 'việc làm part-time, sinh viên, ca làm, EduShift', 'seo', TRUE),
            ('seo_og_image', '', 'seo', TRUE),
            ('landing_hero_title', 'Tìm đúng người. Nhận đúng ca.', 'landing', TRUE),
            ('landing_hero_description', 'Kết nối sinh viên với các ca làm phù hợp lịch học.', 'landing', TRUE),
            ('landing_maintenance', 'false', 'landing', TRUE)
        ON CONFLICT (key) DO NOTHING
        """
    )
    op.execute(
        """
        INSERT INTO notification_policies (
            kind, title_template, body_template, in_app_enabled, email_enabled, push_enabled, version, updated_at
        ) VALUES
            ('INFO', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP),
            ('MATCH', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP),
            ('FOLLOWED_EMPLOYER', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP),
            ('APPLICATION', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP),
            ('INVITATION', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP),
            ('ATTENDANCE', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP),
            ('VERIFICATION', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP)
        ON CONFLICT (kind) DO NOTHING
        """
    )
    op.execute(
        """
        INSERT INTO employer_plans (id, code, name, post_limit, price, description, is_active, created_at)
        SELECT
            '00000000-0000-0000-0000-000000000001',
            'FREE',
            'Miễn phí',
            5,
            0,
            '5 lượt đăng ca miễn phí tổng cộng',
            TRUE,
            CURRENT_TIMESTAMP
        WHERE NOT EXISTS (SELECT 1 FROM employer_plans WHERE code = 'FREE')
        """
    )


def downgrade() -> None:
    raise NotImplementedError('Downgrade from baseline migration 0001_baseline is not supported.')
