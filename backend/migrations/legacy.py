"""Frozen legacy schema migration statements for databases created before Alembic."""

from sqlalchemy import Engine, text

LEGACY_STATEMENTS = [
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS phone VARCHAR(30)',
    'ALTER TABLE students ADD COLUMN IF NOT EXISTS phone VARCHAR(30)',
    'ALTER TABLE students ADD COLUMN IF NOT EXISTS major VARCHAR(200)',
    "ALTER TABLE students ADD COLUMN IF NOT EXISTS skills TEXT DEFAULT ''",
    'ALTER TABLE students ADD COLUMN IF NOT EXISTS average_rating FLOAT',
    'ALTER TABLE students ALTER COLUMN average_rating DROP DEFAULT',
    'ALTER TABLE students ADD COLUMN IF NOT EXISTS latitude FLOAT',
    'ALTER TABLE students ADD COLUMN IF NOT EXISTS longitude FLOAT',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS average_rating FLOAT',
    'CREATE TABLE IF NOT EXISTS employer_follows (student_id UUID NOT NULL REFERENCES students(user_id) ON DELETE CASCADE, employer_id UUID NOT NULL REFERENCES employers(user_id) ON DELETE CASCADE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (student_id, employer_id))',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_data TEXT',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE shifts ADD COLUMN IF NOT EXISTS description TEXT',
    'ALTER TABLE shifts ADD COLUMN IF NOT EXISTS location VARCHAR(300)',
    'ALTER TABLE shifts ADD COLUMN IF NOT EXISTS hourly_rate FLOAT',
    "ALTER TABLE shifts ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'OPEN'",
    'ALTER TABLE shifts ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    "ALTER TABLE shifts ADD COLUMN IF NOT EXISTS required_skills TEXT DEFAULT ''",
    'ALTER TABLE shifts ADD COLUMN IF NOT EXISTS required_workers INTEGER DEFAULT 1',
    'ALTER TABLE shifts ADD COLUMN IF NOT EXISTS latitude FLOAT',
    'ALTER TABLE shifts ADD COLUMN IF NOT EXISTS longitude FLOAT',
    "ALTER TABLE applications ADD COLUMN IF NOT EXISTS match_reasons TEXT DEFAULT ''",
    "ALTER TABLE applications ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'PENDING'",
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMP',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS checked_out_at TIMESTAMP',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS cancellation_reason TEXT',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS cancellation_requested_by VARCHAR(20)',
    'ALTER TABLE applications ADD COLUMN IF NOT EXISTS cancellation_requested_at TIMESTAMP',
    "ALTER TABLE notifications ADD COLUMN IF NOT EXISTS kind VARCHAR(30) DEFAULT 'INFO'",
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS template_version INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS email_enabled BOOLEAN NOT NULL DEFAULT FALSE',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_enabled BOOLEAN NOT NULL DEFAULT TRUE',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS email_attempts INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS email_next_attempt_at TIMESTAMP',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMP',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS shift_id UUID',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT FALSE',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_attempts INTEGER DEFAULT 0',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_next_attempt_at TIMESTAMP',
    'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_sent_at TIMESTAMP',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS title VARCHAR(200)',
    "ALTER TABLE schedules ADD COLUMN IF NOT EXISTS type VARCHAR(20) DEFAULT 'STUDY'",
    "ALTER TABLE schedules ADD COLUMN IF NOT EXISTS source VARCHAR(20) DEFAULT 'MANUAL'",
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS application_id UUID REFERENCES applications(id) ON DELETE CASCADE',
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_schedules_application_id ON schedules(application_id)',
    'CREATE TABLE IF NOT EXISTS employer_plans (id UUID PRIMARY KEY, code VARCHAR(40) UNIQUE NOT NULL, name VARCHAR(120) NOT NULL, post_limit INTEGER, price INTEGER NOT NULL DEFAULT 0, is_active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE IF NOT EXISTS employer_subscriptions (employer_id UUID PRIMARY KEY REFERENCES employers(user_id) ON DELETE CASCADE, plan_id UUID NOT NULL REFERENCES employer_plans(id), posts_used INTEGER NOT NULL DEFAULT 0, started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)',
    'ALTER TABLE employer_subscriptions ADD COLUMN IF NOT EXISTS free_posts_used INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE employer_subscriptions ADD COLUMN IF NOT EXISTS purchased_post_limit INTEGER',
    'ALTER TABLE employer_subscriptions ADD COLUMN IF NOT EXISTS purchased_name VARCHAR(120)',
    'ALTER TABLE employer_subscriptions ADD COLUMN IF NOT EXISTS purchased_price INTEGER',
    'ALTER TABLE employer_subscriptions ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP',
    "CREATE TABLE IF NOT EXISTS employer_payments (id UUID PRIMARY KEY, employer_id UUID NOT NULL REFERENCES employers(user_id) ON DELETE CASCADE, plan_id UUID NOT NULL REFERENCES employer_plans(id), amount INTEGER NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'PENDING', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, confirmed_at TIMESTAMP)",
    'ALTER TABLE employer_plans ADD COLUMN IF NOT EXISTS duration_days INTEGER',
    "ALTER TABLE employer_plans ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE employer_payments ADD COLUMN IF NOT EXISTS post_limit INTEGER',
    'ALTER TABLE employer_payments ADD COLUMN IF NOT EXISTS duration_days INTEGER NOT NULL DEFAULT 30',
    "ALTER TABLE employer_payments ADD COLUMN IF NOT EXISTS plan_name VARCHAR(120) NOT NULL DEFAULT ''",
    'ALTER TABLE employer_payments ADD COLUMN IF NOT EXISTS provider_event_id VARCHAR(100) UNIQUE',
    "CREATE TABLE IF NOT EXISTS admin_audit (id UUID PRIMARY KEY, actor_id UUID NOT NULL REFERENCES users(id), action VARCHAR(100) NOT NULL, target_id VARCHAR(100) NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    "CREATE TABLE IF NOT EXISTS system_settings (key VARCHAR(120) PRIMARY KEY, value TEXT NOT NULL DEFAULT '', group_name VARCHAR(40) NOT NULL DEFAULT 'general', is_public BOOLEAN NOT NULL DEFAULT FALSE, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    'ALTER TABLE system_settings ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP',
    'UPDATE system_settings SET updated_at = CURRENT_TIMESTAMP WHERE updated_at IS NULL',
    "INSERT INTO system_settings (key, value, group_name, is_public) VALUES ('brand_name', 'EduShift', 'branding', TRUE), ('brand_tagline', 'Đúng người, đúng ca', 'branding', TRUE), ('brand_logo_url', '', 'branding', TRUE), ('brand_primary_color', '#B10E6B', 'branding', TRUE), ('seo_title', 'EduShift · Đúng người, đúng ca', 'seo', TRUE), ('seo_description', 'Nền tảng kết nối việc làm part-time theo lịch học.', 'seo', TRUE), ('seo_keywords', 'việc làm part-time, sinh viên, ca làm, EduShift', 'seo', TRUE), ('seo_og_image', '', 'seo', TRUE), ('landing_hero_title', 'Tìm đúng người. Nhận đúng ca.', 'landing', TRUE), ('landing_hero_description', 'Kết nối sinh viên với các ca làm phù hợp lịch học.', 'landing', TRUE), ('landing_maintenance', 'false', 'landing', TRUE) ON CONFLICT (key) DO NOTHING",
    "CREATE TABLE IF NOT EXISTS notification_policies (kind VARCHAR(30) PRIMARY KEY, title_template VARCHAR(220) NOT NULL DEFAULT '{title}', body_template TEXT NOT NULL DEFAULT '{body}', in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE, email_enabled BOOLEAN NOT NULL DEFAULT FALSE, push_enabled BOOLEAN NOT NULL DEFAULT TRUE, version INTEGER NOT NULL DEFAULT 1, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    "INSERT INTO notification_policies (kind, title_template, body_template, in_app_enabled, email_enabled, push_enabled, version, updated_at) VALUES ('INFO', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP), ('MATCH', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP), ('FOLLOWED_EMPLOYER', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP), ('APPLICATION', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP), ('INVITATION', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP), ('ATTENDANCE', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP), ('VERIFICATION', '{title}', '{body}', TRUE, FALSE, TRUE, 1, CURRENT_TIMESTAMP) ON CONFLICT (kind) DO NOTHING",
    "INSERT INTO employer_plans (id, code, name, post_limit, price, description, is_active, created_at) SELECT '00000000-0000-0000-0000-000000000001', 'FREE', 'Miễn phí', 5, 0, '5 lượt đăng ca miễn phí tổng cộng', TRUE, CURRENT_TIMESTAMP WHERE NOT EXISTS (SELECT 1 FROM employer_plans WHERE code = 'FREE')",
    "UPDATE employer_plans SET description = '5 lượt đăng ca miễn phí tổng cộng' WHERE code = 'FREE' AND description = ''",
    "INSERT INTO employer_subscriptions (employer_id, plan_id, posts_used, free_posts_used, started_at) SELECT e.user_id, p.id, COUNT(s.id), COUNT(s.id), CURRENT_TIMESTAMP FROM employers e CROSS JOIN employer_plans p LEFT JOIN shifts s ON s.employer_id = e.user_id WHERE p.code = 'FREE' AND NOT EXISTS (SELECT 1 FROM employer_subscriptions q WHERE q.employer_id = e.user_id) GROUP BY e.user_id, p.id",
    "UPDATE employer_subscriptions q SET free_posts_used = GREATEST(q.free_posts_used, COALESCE((SELECT COUNT(*) FROM shifts s WHERE s.employer_id = q.employer_id), 0)) WHERE q.plan_id = (SELECT id FROM employer_plans WHERE code = 'FREE')",
    "UPDATE students SET average_rating = NULL WHERE average_rating = 5 AND NOT EXISTS (SELECT 1 FROM reviews r JOIN applications a ON a.id = r.application_id WHERE a.student_id = students.user_id AND r.reviewer_role = 'EMPLOYER')",
    "CREATE TABLE IF NOT EXISTS login_attempts (id UUID PRIMARY KEY, identifier_key VARCHAR(255) NOT NULL, ip VARCHAR(64) NOT NULL, action VARCHAR(32) NOT NULL DEFAULT 'login', success BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    "ALTER TABLE login_attempts ADD COLUMN IF NOT EXISTS action VARCHAR(32) NOT NULL DEFAULT 'login'",
    'CREATE INDEX IF NOT EXISTS ix_login_attempts_identifier_created ON login_attempts(identifier_key, created_at)',
    'CREATE INDEX IF NOT EXISTS ix_login_attempts_ip_created ON login_attempts(ip, created_at)',
    'CREATE INDEX IF NOT EXISTS ix_login_attempts_created_at ON login_attempts(created_at)',
    'CREATE TABLE IF NOT EXISTS refresh_tokens (id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, token_hash VARCHAR(64) UNIQUE NOT NULL, family_id UUID NOT NULL, expires_at TIMESTAMP NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, revoked_at TIMESTAMP, rotated_at TIMESTAMP, user_agent TEXT)',
    'CREATE INDEX IF NOT EXISTS ix_refresh_tokens_user_id ON refresh_tokens(user_id)',
    'CREATE INDEX IF NOT EXISTS ix_refresh_tokens_family_id ON refresh_tokens(family_id)',
]


# Created by revisions after 0001_baseline, which run next and would find them already there.
POST_BASELINE_TABLES = {'wallet_transactions'}


def apply_legacy_schema(engine: Engine) -> None:
    """Bring a pre-Alembic database up to the 0001_baseline schema state.

    Mirrors the old startup path exactly: create_all() for tables that an older
    database may not have yet, then the frozen ALTER/backfill statements.
    create_all() never alters existing tables, so columns added by revisions after
    0001_baseline are left to those revisions. A table that is missing entirely is
    created from the current models; that only matters for databases older than
    the table itself, which no deployed EduShift database is.
    """
    from app import models  # noqa: F401  (registers every table on Base.metadata)
    from app.database import Base

    Base.metadata.create_all(
        bind=engine,
        tables=[table for table in Base.metadata.sorted_tables if table.name not in POST_BASELINE_TABLES],
    )
    with engine.begin() as connection:
        for statement in LEGACY_STATEMENTS:
            connection.execute(text(statement))
