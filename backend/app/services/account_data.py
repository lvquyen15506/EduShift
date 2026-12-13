"""Self-service data export and account deletion (Luật 91/2025/QH15, Nghị định 356/2025/NĐ-CP).

Deletion decisions per table (the user row itself is kept as an anonymised tombstone because
applications, reviews, payments and the admin audit log reference it):

* users: email, username, avatar removed; password replaced by an unusable hash; login blocked
  (is_active=False, deleted_at set); every session revoked.
* students / employers: personal fields blanked, display name becomes DELETED_NAME; an employer
  is unverified so it disappears from public pages and its live shifts are closed.
* applications, reviews: kept for the other party's records. Review comments written by the
  deleted user are blanked, ratings are kept (they feed the counterpart's average).
  Pending applications/invitations are removed or rejected; upcoming accepted ones are cancelled
  and the other party is notified.
* schedules, follows, notifications, chat messages, push token, OTPs, login attempts: deleted.
* employer subscriptions and payments: kept (accounting records), they hold no personal data.
* admin audit log: kept (security record, references the user id only).
"""

import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from .. import models
from ..core.security import pwd_context, revoke_user_sessions
from ..matching import schedule_window
from .admin import ensure_admin_remains
from .avatars import avatar_url
from .notifications import build_notification
from .schedules import remove_shift_schedule
from .storage import get_storage

DELETED_NAME = 'Tài khoản đã xoá'
EXPORT_ACTION = 'data_export'
EXPORT_LIMIT = 3
EXPORT_WINDOW = timedelta(hours=1)


def active_students(db: Session):
    """Students whose account has not been deleted; use instead of querying Student directly."""
    return (
        db.query(models.Student)
        .join(models.User, models.User.id == models.Student.user_id)
        .filter(models.User.deleted_at.is_(None))
    )


def students_for_matching(db: Session, shifts):
    """Active students with only the schedule rows that matching against these shifts can use.

    Loading every row of every student made the dashboard and candidate list take seconds once
    students had a full semester of classes. The partial `schedules` collection is for reading only.
    """
    start, end = schedule_window(shifts)
    rows = models.Student.schedules.and_(models.Schedule.start_time < end, models.Schedule.end_time > start)
    return active_students(db).options(selectinload(rows))


def _iso(value: datetime | None) -> str | None:
    return value.replace(tzinfo=UTC).isoformat() if value else None


def _plain(value):
    if isinstance(value, datetime):
        return _iso(value)
    return str(value) if isinstance(value, uuid.UUID) else value


def _row(item, skip: frozenset[str] = frozenset()) -> dict:
    return {c.name: _plain(getattr(item, c.name)) for c in item.__table__.columns if c.name not in skip}


def check_export_rate_limit(db: Session, user: models.User) -> None:
    since = datetime.utcnow() - EXPORT_WINDOW
    used = (
        db.query(func.count(models.LoginAttempt.id))
        .filter(
            models.LoginAttempt.action == EXPORT_ACTION,
            models.LoginAttempt.identifier_key == str(user.id),
            models.LoginAttempt.created_at >= since,
        )
        .scalar()
    )
    if used >= EXPORT_LIMIT:
        raise HTTPException(429, 'Bạn đã tải dữ liệu quá nhiều lần. Vui lòng thử lại sau 1 giờ.')


def build_export(db: Session, user: models.User) -> dict:
    """Everything the user owns. Never includes password hashes, token values or other people's identity."""
    data: dict = {
        'exported_at': datetime.now(UTC).isoformat(),
        'account': {
            'id': str(user.id),
            'username': user.username,
            'email': user.email,
            'role': user.role,
            'created_at': _iso(user.created_at),
            'avatar_url': avatar_url(user),
        },
        'profile': None,
        'notifications': [
            _row(n, frozenset({'user_id'}))
            for n in db.query(models.Notification)
            .filter_by(user_id=user.id)
            .order_by(models.Notification.created_at)
        ],
        'chat_messages': [
            {'role': m.role, 'content': m.content, 'created_at': _iso(m.created_at)}
            for m in db.query(models.ChatMessage)
            .filter_by(user_id=user.id)
            .order_by(models.ChatMessage.created_at)
        ],
        'push_token': _push_info(db, user),
        'sessions': [
            {'created_at': _iso(t.created_at), 'expires_at': _iso(t.expires_at), 'user_agent': t.user_agent}
            for t in db.query(models.RefreshToken).filter_by(user_id=user.id, revoked_at=None)
        ],
    }
    if user.student_profile:
        data.update(_student_export(db, user))
    if user.employer_profile:
        data.update(_employer_export(db, user))
    return data


def _push_info(db: Session, user: models.User):
    token = db.query(models.PushToken).filter_by(user_id=user.id).first()
    return {'platform': token.platform, 'registered_at': _iso(token.registered_at)} if token else None


def _student_export(db: Session, user: models.User) -> dict:
    student = user.student_profile
    applications = db.query(models.Application).filter_by(student_id=user.id).all()
    reviews = (
        db.query(models.Review)
        .join(models.Application, models.Application.id == models.Review.application_id)
        .filter(models.Application.student_id == user.id)
        .all()
    )
    return {
        'profile': _row(student, frozenset({'user_id'})),
        'schedules': [_row(s, frozenset({'student_id'})) for s in student.schedules],
        'applications': [
            {
                **_row(a, frozenset({'student_id'})),
                'shift_title': a.shift.title,
                'employer_name': a.shift.employer.display_name,
            }
            for a in applications
        ],
        'reviews': [
            {
                **_row(r, frozenset({'id'})),
                'direction': 'given' if r.reviewer_role == 'STUDENT' else 'received',
            }
            for r in reviews
        ],
        'following': [
            str(f.employer_id) for f in db.query(models.EmployerFollow).filter_by(student_id=user.id)
        ],
    }


def _employer_export(db: Session, user: models.User) -> dict:
    employer = user.employer_profile
    shifts = db.query(models.JobShift).filter_by(employer_id=user.id).order_by(models.JobShift.created_at)
    subscription = db.query(models.EmployerSubscription).filter_by(employer_id=user.id).first()
    reviews = (
        db.query(models.Review)
        .join(models.Application, models.Application.id == models.Review.application_id)
        .join(models.JobShift, models.JobShift.id == models.Application.shift_id)
        .filter(models.JobShift.employer_id == user.id)
        .all()
    )
    return {
        'profile': _row(employer, frozenset({'user_id'})),
        'shifts': [
            {
                **_row(s, frozenset({'employer_id'})),
                # Applicants are other people: only aggregate counts are exported.
                'applications_by_status': dict(
                    db.query(models.Application.status, func.count(models.Application.id))
                    .filter(models.Application.shift_id == s.id)
                    .group_by(models.Application.status)
                    .all()
                ),
            }
            for s in shifts
        ],
        'reviews': [
            {
                **_row(r, frozenset({'id'})),
                'direction': 'given' if r.reviewer_role == 'EMPLOYER' else 'received',
            }
            for r in reviews
        ],
        'subscription': _row(subscription, frozenset({'employer_id'})) if subscription else None,
        'payments': [
            _row(p, frozenset({'employer_id'}))
            for p in db.query(models.EmployerPayment)
            .filter_by(employer_id=user.id)
            .order_by(models.EmployerPayment.created_at)
        ],
    }


def _notify(db: Session, user_id, shift: models.JobShift, title: str, body: str) -> None:
    db.add(
        build_notification(db, user_id=user_id, shift_id=shift.id, title=title, body=body, kind='APPLICATION')
    )


def _cancel(db: Session, application: models.Application, by: str, reason: str) -> None:
    application.status = 'CANCELLED'
    application.cancellation_reason = reason
    application.cancellation_requested_by = by
    application.cancellation_requested_at = datetime.utcnow()
    remove_shift_schedule(db, application)


def _wind_down_student(db: Session, user: models.User) -> None:
    now = datetime.utcnow()
    for app in db.query(models.Application).filter_by(student_id=user.id).all():
        shift = app.shift
        if app.status in {'PENDING', 'INVITED'}:
            db.delete(app)
        elif (
            app.status in {'ACCEPTED', 'LEAVE_REQUESTED'} and not app.checked_in_at and shift.start_time > now
        ):
            _cancel(db, app, 'STUDENT', 'Sinh viên đã xoá tài khoản')
            if shift.status == 'FULL':
                shift.status = 'OPEN'
            _notify(
                db,
                shift.employer_id,
                shift,
                'Sinh viên đã huỷ ca',
                f'Một sinh viên đã xoá tài khoản và huỷ ca {shift.title}.',
            )
    db.flush()
    own_reviews = (
        db.query(models.Review)
        .join(models.Application, models.Application.id == models.Review.application_id)
        .filter(models.Application.student_id == user.id, models.Review.reviewer_role == 'STUDENT')
    )
    for review in own_reviews:
        review.comment = ''
    db.query(models.Schedule).filter_by(student_id=user.id).delete(synchronize_session=False)
    db.query(models.EmployerFollow).filter_by(student_id=user.id).delete(synchronize_session=False)
    profile = user.student_profile
    profile.full_name = DELETED_NAME
    profile.phone = profile.university = profile.major = None
    profile.skills = ''
    profile.latitude = profile.longitude = None


def _wind_down_employer(db: Session, user: models.User) -> None:
    now = datetime.utcnow()
    for shift in db.query(models.JobShift).filter_by(employer_id=user.id).all():
        live = shift.status in {'OPEN', 'FULL'} and shift.start_time > now
        for app in list(shift.applications) if live else []:
            if app.checked_in_at:
                continue
            if app.status in {'PENDING', 'INVITED'}:
                app.status = 'REJECTED'
            elif app.status in {'ACCEPTED', 'LEAVE_REQUESTED'}:
                _cancel(db, app, 'EMPLOYER', 'Doanh nghiệp đã xoá tài khoản')
            else:
                continue
            _notify(
                db,
                app.student_id,
                shift,
                'Ca làm đã bị huỷ',
                f'Doanh nghiệp đã xoá tài khoản nên ca {shift.title} không còn.',
            )
        if live:
            shift.status = 'CLOSED'
    db.flush()
    own_reviews = (
        db.query(models.Review)
        .join(models.Application, models.Application.id == models.Review.application_id)
        .join(models.JobShift, models.JobShift.id == models.Application.shift_id)
        .filter(models.JobShift.employer_id == user.id, models.Review.reviewer_role == 'EMPLOYER')
    )
    for review in own_reviews:
        review.comment = ''
    db.query(models.EmployerFollow).filter_by(employer_id=user.id).delete(synchronize_session=False)
    profile = user.employer_profile
    profile.company_name = DELETED_NAME
    profile.address = profile.phone = profile.tax_code = None
    profile.is_verified = False


def delete_account(db: Session, user: models.User) -> None:
    """Anonymise the account and its personal data. The caller has verified the password."""
    if user.role == 'ADMIN':
        try:
            ensure_admin_remains(db, user)
        except HTTPException:
            raise HTTPException(409, 'Bạn là quản trị viên cuối cùng nên không thể xoá tài khoản') from None
    identifiers = {k.lower() for k in (user.email, user.username, str(user.id)) if k}
    if user.student_profile:
        _wind_down_student(db, user)
    if user.employer_profile:
        _wind_down_employer(db, user)
    for model in (models.Notification, models.ChatMessage, models.PushToken):
        db.query(model).filter_by(user_id=user.id).delete(synchronize_session=False)
    if user.email:
        db.query(models.EmailOtp).filter(func.lower(models.EmailOtp.email) == user.email.lower()).delete(
            synchronize_session=False
        )
    db.query(models.LoginAttempt).filter(models.LoginAttempt.identifier_key.in_(identifiers)).delete(
        synchronize_session=False
    )
    old_avatar = user.avatar_key
    user.avatar_key = None
    user.avatar_data = None
    user.email = None
    user.username = None
    user.password_hash = pwd_context.hash(secrets.token_urlsafe(32))
    user.is_active = False
    user.deleted_at = datetime.utcnow()
    revoke_user_sessions(db, user)
    db.commit()
    if old_avatar:
        get_storage().delete(old_avatar)
