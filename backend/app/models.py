import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    false,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from .database import Base

SIMULATED_LABEL = '[Mô phỏng] '


class User(Base):
    __tablename__ = 'users'
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String(80), unique=True, index=True, nullable=True)
    email = Column(String(255), unique=True, index=True, nullable=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    deleted_at = Column(DateTime, nullable=True)
    token_version = Column(Integer, nullable=False, default=0, server_default='0')
    avatar_data = Column(Text)  # deprecated: emptied by app.scripts.migrate_avatars
    avatar_key = Column(String(200))
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    student_profile = relationship(
        'Student', back_populates='user', uselist=False, cascade='all, delete-orphan'
    )
    employer_profile = relationship(
        'Employer', back_populates='user', uselist=False, cascade='all, delete-orphan'
    )
    notifications = relationship('Notification', back_populates='user', cascade='all, delete-orphan')
    chat_messages = relationship('ChatMessage', back_populates='user', cascade='all, delete-orphan')
    refresh_tokens = relationship('RefreshToken', back_populates='user', cascade='all, delete-orphan')


class ChatMessage(Base):
    __tablename__ = 'chat_messages'
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(
        UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True
    )
    role = Column(String(20), nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    user = relationship('User', back_populates='chat_messages')


class Student(Base):
    __tablename__ = 'students'
    user_id = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    full_name = Column(String(150), nullable=False)
    phone = Column(String(30))
    university = Column(String(200))
    major = Column(String(200))
    skills = Column(Text, default='')
    average_rating = Column(Float, nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    user = relationship('User', back_populates='student_profile')
    schedules = relationship('Schedule', back_populates='student', cascade='all, delete-orphan')
    applications = relationship('Application', back_populates='student', cascade='all, delete-orphan')


class Employer(Base):
    __tablename__ = 'employers'
    user_id = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    company_name = Column(String(200), nullable=False)
    # Seen by the employer and admins only: for a household business it is a personal ID number.
    tax_code = Column(String(14))
    address = Column(String(300))
    phone = Column(String(30))
    is_verified = Column(Boolean, default=False)
    # Demo business: set by an admin at creation and never changed afterwards.
    is_simulated = Column(Boolean, nullable=False, default=False, server_default=false())
    # Prepaid credit in VND, spent on plans inside EduShift and never paid out. Changed only through
    # services.wallet, which writes a WalletTransaction for every change.
    balance = Column(Integer, nullable=False, default=0, server_default=text('0'))
    average_rating = Column(Float, nullable=True)
    user = relationship('User', back_populates='employer_profile')
    shifts = relationship('JobShift', back_populates='employer', cascade='all, delete-orphan')

    @property
    def display_name(self) -> str:
        """Name for everyone but the owner. The label comes first so a cut-off name still shows it."""
        return SIMULATED_LABEL + self.company_name if self.is_simulated else self.company_name


class EmployerFollow(Base):
    __tablename__ = 'employer_follows'
    student_id = Column(
        UUID(as_uuid=True), ForeignKey('students.user_id', ondelete='CASCADE'), primary_key=True
    )
    employer_id = Column(
        UUID(as_uuid=True), ForeignKey('employers.user_id', ondelete='CASCADE'), primary_key=True
    )
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class EmployerPlan(Base):
    __tablename__ = 'employer_plans'
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code = Column(String(40), unique=True, nullable=False)
    name = Column(String(120), nullable=False)
    post_limit = Column(Integer, nullable=True)
    price = Column(Integer, nullable=False, default=0)
    duration_days = Column(Integer, nullable=True)
    description = Column(Text, nullable=False, default='')
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class EmployerSubscription(Base):
    __tablename__ = 'employer_subscriptions'
    employer_id = Column(
        UUID(as_uuid=True), ForeignKey('employers.user_id', ondelete='CASCADE'), primary_key=True
    )
    plan_id = Column(UUID(as_uuid=True), ForeignKey('employer_plans.id'), nullable=False)
    posts_used = Column(Integer, nullable=False, default=0)
    free_posts_used = Column(Integer, nullable=False, default=0)
    purchased_post_limit = Column(Integer, nullable=True)
    purchased_name = Column(String(120), nullable=True)
    purchased_price = Column(Integer, nullable=True)
    started_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=True)
    plan = relationship('EmployerPlan')
    employer = relationship('Employer')


class EmployerPayment(Base):
    __tablename__ = 'employer_payments'
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    employer_id = Column(
        UUID(as_uuid=True), ForeignKey('employers.user_id', ondelete='CASCADE'), nullable=False
    )
    # PLAN buys a plan; TOPUP adds its amount to the employer's balance and has no plan.
    kind = Column(String(20), nullable=False, default='PLAN', server_default='PLAN')
    plan_id = Column(UUID(as_uuid=True), ForeignKey('employer_plans.id'), nullable=True)
    amount = Column(Integer, nullable=False)
    post_limit = Column(Integer, nullable=True)
    duration_days = Column(Integer, nullable=False, default=30)
    plan_name = Column(String(120), nullable=False, default='')
    provider_event_id = Column(String(100), nullable=True, unique=True)
    status = Column(String(20), nullable=False, default='PENDING')
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    confirmed_at = Column(DateTime, nullable=True)
    provider = Column(String(20), nullable=False, default='MOCK', server_default='MOCK')
    provider_ref = Column(String(100), nullable=True)
    method = Column(String(20), nullable=True)
    expires_at = Column(DateTime, nullable=True)
    revoked_at = Column(DateTime, nullable=True)
    revoked_by = Column(UUID(as_uuid=True), ForeignKey('users.id'), nullable=True)
    revoke_reason = Column(String(500), nullable=True)

    __table_args__ = (Index('ix_employer_payments_employer_created', 'employer_id', 'created_at'),)


class WalletTransaction(Base):
    """One change to an employer's balance. Rows are only ever added, so the history adds up."""

    __tablename__ = 'wallet_transactions'
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    employer_id = Column(
        UUID(as_uuid=True), ForeignKey('employers.user_id', ondelete='CASCADE'), nullable=False
    )
    # TOPUP, PURCHASE, REFUND, TOPUP_REVOKE, ADMIN_CREDIT or ADMIN_DEBIT
    kind = Column(String(20), nullable=False)
    amount = Column(Integer, nullable=False)  # signed: positive adds to the balance
    balance_after = Column(Integer, nullable=False)
    payment_id = Column(UUID(as_uuid=True), ForeignKey('employer_payments.id'), nullable=True)
    actor_id = Column(UUID(as_uuid=True), ForeignKey('users.id'), nullable=True)
    note = Column(String(500), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    __table_args__ = (Index('ix_wallet_transactions_employer_created', 'employer_id', 'created_at'),)


class AdminAudit(Base):
    __tablename__ = 'admin_audit'
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actor_id = Column(UUID(as_uuid=True), ForeignKey('users.id'), nullable=False)
    action = Column(String(100), nullable=False)
    target_id = Column(String(100), nullable=False)
    detail = Column(Text, nullable=False, default='')
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class SystemSetting(Base):
    __tablename__ = 'system_settings'
    key = Column(String(120), primary_key=True)
    value = Column(Text, nullable=False, default='')
    group_name = Column(String(40), nullable=False, default='general')
    is_public = Column(Boolean, nullable=False, default=False)
    updated_at = Column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        server_default=text('CURRENT_TIMESTAMP'),
        nullable=False,
    )


class Schedule(Base):
    __tablename__ = 'schedules'
    __table_args__ = (
        Index('uq_schedules_application_id', 'application_id', unique=True),
        Index('ix_schedules_student_start', 'student_id', 'start_time'),
    )
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    student_id = Column(
        UUID(as_uuid=True), ForeignKey('students.user_id', ondelete='CASCADE'), nullable=False
    )
    start_time = Column(DateTime, nullable=False)
    end_time = Column(DateTime, nullable=False)
    title = Column(String(200))
    type = Column(String(20), nullable=False, default='STUDY')
    source = Column(String(20), nullable=False, default='MANUAL')
    application_id = Column(
        UUID(as_uuid=True), ForeignKey('applications.id', ondelete='CASCADE'), unique=True, nullable=True
    )
    student = relationship('Student', back_populates='schedules')
    application = relationship('Application')


class JobShift(Base):
    __tablename__ = 'shifts'
    __table_args__ = (Index('ix_shifts_employer_created', 'employer_id', 'created_at'),)
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    employer_id = Column(
        UUID(as_uuid=True), ForeignKey('employers.user_id', ondelete='CASCADE'), nullable=False
    )
    title = Column(String(200), nullable=False)
    description = Column(Text)
    location = Column(String(300), nullable=False)
    start_time = Column(DateTime, nullable=False)
    end_time = Column(DateTime, nullable=False)
    hourly_rate = Column(Float)
    required_workers = Column(Integer, default=1)
    required_skills = Column(Text, default='')
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    status = Column(String(20), default='OPEN')
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    employer = relationship('Employer', back_populates='shifts')
    applications = relationship('Application', back_populates='shift', cascade='all, delete-orphan')


class Application(Base):
    __tablename__ = 'applications'
    __table_args__ = (
        UniqueConstraint('student_id', 'shift_id', name='uq_application_student_shift'),
        Index('ix_applications_shift_status', 'shift_id', 'status'),
    )
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    student_id = Column(
        UUID(as_uuid=True), ForeignKey('students.user_id', ondelete='CASCADE'), nullable=False
    )
    shift_id = Column(UUID(as_uuid=True), ForeignKey('shifts.id', ondelete='CASCADE'), nullable=False)
    match_score = Column(Float, default=0)
    match_reasons = Column(Text, default='')
    status = Column(String(20), default='PENDING')
    applied_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    checked_in_at = Column(DateTime, nullable=True)
    checked_out_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    cancellation_reason = Column(Text, nullable=True)
    cancellation_requested_by = Column(String(20), nullable=True)
    cancellation_requested_at = Column(DateTime, nullable=True)
    student = relationship('Student', back_populates='applications')
    shift = relationship('JobShift', back_populates='applications')


class Review(Base):
    __tablename__ = 'reviews'
    __table_args__ = (UniqueConstraint('application_id', 'reviewer_role', name='uq_review_application_role'),)
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    application_id = Column(
        UUID(as_uuid=True), ForeignKey('applications.id', ondelete='CASCADE'), nullable=False
    )
    reviewer_role = Column(String(20), nullable=False)
    rating = Column(Integer, nullable=False)
    comment = Column(Text, default='')
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class Notification(Base):
    __tablename__ = 'notifications'
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    shift_id = Column(UUID(as_uuid=True), nullable=True)
    title = Column(String(220), nullable=False)
    body = Column(Text, nullable=False)
    kind = Column(String(30), default='INFO')
    template_version = Column(Integer, nullable=False, default=1)
    in_app_enabled = Column(Boolean, nullable=False, default=True)
    email_enabled = Column(Boolean, nullable=False, default=False)
    push_enabled = Column(Boolean, nullable=False, default=True)
    email_attempts = Column(Integer, nullable=False, default=0)
    email_next_attempt_at = Column(DateTime, nullable=True)
    email_sent_at = Column(DateTime, nullable=True)
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    push_attempts = Column(Integer, default=0, nullable=False)
    push_next_attempt_at = Column(DateTime, nullable=True)
    push_sent_at = Column(DateTime, nullable=True)
    user = relationship('User', back_populates='notifications')


class NotificationPolicy(Base):
    __tablename__ = 'notification_policies'
    kind = Column(String(30), primary_key=True)
    title_template = Column(String(220), nullable=False, default='{title}')
    body_template = Column(Text, nullable=False, default='{body}')
    in_app_enabled = Column(Boolean, nullable=False, default=True)
    email_enabled = Column(Boolean, nullable=False, default=False)
    push_enabled = Column(Boolean, nullable=False, default=True)
    version = Column(Integer, nullable=False, default=1)
    updated_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class PushToken(Base):
    __tablename__ = 'push_tokens'
    user_id = Column(UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    token = Column(String(250), unique=True, nullable=False)
    platform = Column(String(20), nullable=False)
    registered_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class EmailOtp(Base):
    __tablename__ = 'email_otps'
    __table_args__ = (UniqueConstraint('email', 'purpose', name='uq_email_otp_purpose'),)
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), nullable=False, index=True)
    purpose = Column(String(20), nullable=False)
    code_hash = Column(String(64), nullable=False)
    payload = Column(Text)
    expires_at = Column(DateTime, nullable=False)
    requested_at = Column(DateTime, nullable=False)
    attempts = Column(Integer, nullable=False, default=0)


class LoginAttempt(Base):
    __tablename__ = 'login_attempts'
    __table_args__ = (
        Index('ix_login_attempts_identifier_created', 'identifier_key', 'created_at'),
        Index('ix_login_attempts_ip_created', 'ip', 'created_at'),
        Index('ix_login_attempts_created_at', 'created_at'),
    )
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    identifier_key = Column(String(255), nullable=False)
    ip = Column(String(64), nullable=False)
    action = Column(String(32), nullable=False, default='login')
    success = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class RefreshToken(Base):
    __tablename__ = 'refresh_tokens'
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(
        UUID(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True
    )
    token_hash = Column(String(64), unique=True, nullable=False)
    family_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    revoked_at = Column(DateTime, nullable=True)
    rotated_at = Column(DateTime, nullable=True)
    user_agent = Column(Text, nullable=True)
    user = relationship('User', back_populates='refresh_tokens')
