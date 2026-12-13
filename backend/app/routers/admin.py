import re
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import models
from ..core.deps import get_db, require_role
from ..core.security import pwd_context, revoke_user_sessions
from ..core.tax_code import SIMULATED_TAX_CODE
from ..schemas.admin import AdminUserCreate, AdminUserUpdate, SystemSettingUpdate, VerificationUpdate
from ..schemas.notifications import NotificationPolicyUpdate
from ..services.admin import (
    DEFAULT_SYSTEM_SETTINGS,
    admin_user_dict,
    audit_admin,
    ensure_admin_remains,
    setting_dict,
)
from ..services.notifications import (
    build_notification,
    notification_policy_dict,
    validate_notification_template,
)
from ..services.shifts import WITHDRAWN, utc_aware
from ..services.stats import admin_weekly

router = APIRouter()


@router.get('/api/admin/dashboard')
def admin_dashboard(user: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)):
    users = db.query(models.User).order_by(models.User.created_at.desc()).limit(8).all()
    return {
        'stats': {
            'users': db.query(models.User).count(),
            'students': db.query(models.Student).count(),
            'employers': db.query(models.Employer).count(),
            'shifts': db.query(models.JobShift).count(),
            'applications': db.query(models.Application)
            .filter(models.Application.status != 'WITHDRAWN')
            .count(),
            # Same rule as the "Chờ duyệt" filter on the accounts page: removed accounts are not waiting.
            'unverified_employers': db.query(models.Employer)
            .join(models.User, models.User.id == models.Employer.user_id)
            .filter(models.Employer.is_verified.is_(False), models.User.deleted_at.is_(None))
            .count(),
            'simulated_employers': db.query(models.Employer)
            .filter(models.Employer.is_simulated.is_(True))
            .count(),
            'leave_requests': db.query(models.Application)
            .filter(models.Application.status == 'LEAVE_REQUESTED')
            .count(),
        },
        'recent_users': [
            {
                'id': str(u.id),
                'name': u.student_profile.full_name
                if u.student_profile
                else u.employer_profile.display_name
                if u.employer_profile
                else u.username or u.email,
                'email': u.email,
                'role': u.role,
                'created_at': u.created_at.isoformat(),
            }
            for u in users
        ],
    }


@router.get('/api/admin/settings')
def admin_settings(actor: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)):
    rows = {row.key: row for row in db.query(models.SystemSetting).all()}
    result = []
    for key, (value, group_name, is_public) in DEFAULT_SYSTEM_SETTINGS.items():
        result.append(
            setting_dict(rows[key])
            if key in rows
            else {
                'key': key,
                'value': value,
                'group_name': group_name,
                'is_public': is_public,
                'updated_at': None,
            }
        )
    result.extend(setting_dict(row) for key, row in rows.items() if key not in DEFAULT_SYSTEM_SETTINGS)
    return result


@router.put('/api/admin/settings/{key}')
def update_system_setting(
    key: str,
    req: SystemSettingUpdate,
    actor: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    if key not in DEFAULT_SYSTEM_SETTINGS:
        raise HTTPException(404, 'Không tìm thấy cấu hình')
    if key == 'brand_logo_url' and req.value:
        if req.value.startswith('data:') and not re.fullmatch(
            r'data:image/(jpeg|png|webp|svg\+xml);base64,[A-Za-z0-9+/=]+', req.value
        ):
            raise HTTPException(422, 'Logo phải là ảnh PNG, JPG, WEBP hoặc SVG hợp lệ')
        if len(req.value) > 1_400_000:
            raise HTTPException(413, 'Logo không được vượt quá 1 MB')
    _, group_name, is_public = DEFAULT_SYSTEM_SETTINGS[key]
    row = db.query(models.SystemSetting).filter_by(key=key).with_for_update().first()
    if row is None:
        row = models.SystemSetting(key=key, value=req.value, group_name=group_name, is_public=is_public)
        db.add(row)
    else:
        row.value = req.value
    audit_admin(db, actor.id, 'SYSTEM_SETTING_UPDATE', key, {'value': req.value})
    db.commit()
    db.refresh(row)
    return setting_dict(row)


@router.get('/api/admin/users')
def admin_users(
    q: str | None = None,
    role: str | None = None,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    query = db.query(models.User)
    if q:
        term = '%' + q.strip()[:100] + '%'
        query = query.filter(or_(models.User.username.ilike(term), models.User.email.ilike(term)))
    if role:
        if role not in {'ADMIN', 'STUDENT', 'EMPLOYER'}:
            raise HTTPException(422, 'Vai trò không hợp lệ')
        query = query.filter(models.User.role == role)
    query = query.options(
        selectinload(models.User.student_profile), selectinload(models.User.employer_profile)
    )
    return [admin_user_dict(u) for u in query.order_by(models.User.created_at.desc()).limit(500).all()]


@router.post('/api/admin/users', status_code=201)
def admin_create_user(
    req: AdminUserCreate, actor: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)
):
    u = models.User(
        username=req.username,
        email=str(req.email).lower(),
        password_hash=pwd_context.hash(req.password),
        role=req.role,
    )
    try:
        db.add(u)
        db.flush()
        if req.role == 'STUDENT':
            db.add(models.Student(user_id=u.id, full_name=req.name))
        elif req.role == 'EMPLOYER':
            db.add(
                models.Employer(
                    user_id=u.id,
                    company_name=req.name,
                    tax_code=req.tax_code,
                    # Nothing to look up for a demo business: creating it is the approval.
                    is_verified=req.is_simulated,
                    is_simulated=req.is_simulated,
                )
            )
        audit_admin(db, actor.id, 'USER_CREATE', u.id, {'role': req.role, 'is_simulated': req.is_simulated})
        db.commit()
        db.refresh(u)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, 'Username hoặc email đã tồn tại') from exc
    return admin_user_dict(u)


@router.get('/api/admin/users/{target_id}')
def admin_get_user(
    target_id: uuid.UUID, actor: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)
):
    u = db.query(models.User).filter_by(id=target_id).first()
    if not u:
        raise HTTPException(404, 'Không tìm thấy tài khoản')
    return admin_user_dict(u)


@router.patch('/api/admin/users/{target_id}')
def admin_update_user(
    target_id: uuid.UUID,
    req: AdminUserUpdate,
    actor: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    u = db.query(models.User).filter_by(id=target_id).with_for_update().first()
    if not u:
        raise HTTPException(404, 'Không tìm thấy tài khoản')
    if u.deleted_at is not None:
        raise HTTPException(409, 'Tài khoản đã xóa mềm')
    changes = req.model_dump(exclude_unset=True)
    role_changed = 'role' in changes and changes['role'] != u.role
    if role_changed:
        if u.role == 'ADMIN':
            ensure_admin_remains(db, u)
        if u.student_profile and (u.student_profile.applications or u.student_profile.schedules):
            raise HTTPException(409, 'Tài khoản có lịch sử, không thể đổi vai trò')
        if u.employer_profile and (
            u.employer_profile.shifts or db.query(models.EmployerPayment).filter_by(employer_id=u.id).first()
        ):
            raise HTTPException(409, 'Tài khoản có lịch sử, không thể đổi vai trò')
        if u.student_profile:
            db.delete(u.student_profile)
        if u.employer_profile:
            db.delete(u.employer_profile)
        db.flush()
        u.role = changes['role']
        if u.role == 'STUDENT':
            db.add(models.Student(user_id=u.id, full_name=changes.get('name') or u.username))
        elif u.role == 'EMPLOYER':
            db.add(models.Employer(user_id=u.id, company_name=changes.get('name') or u.username))
    if changes.get('is_active') is False and u.is_active:
        if u.id == actor.id:
            raise HTTPException(409, 'Không thể tự vô hiệu hóa tài khoản')
        if u.role == 'ADMIN':
            ensure_admin_remains(db, u)
    for field in ('username', 'email', 'is_active'):
        if field in changes:
            if changes[field] is None:
                raise HTTPException(422, 'Không thể đặt giá trị rỗng')
            setattr(u, field, str(changes[field]).lower() if field == 'email' else changes[field])
    if changes.get('name') and not role_changed:
        if u.student_profile:
            u.student_profile.full_name = changes['name']
        elif u.employer_profile:
            u.employer_profile.company_name = changes['name']
    if changes.get('tax_code') and u.employer_profile:
        if u.employer_profile.is_simulated:
            raise HTTPException(409, SIMULATED_TAX_CODE)
        u.employer_profile.tax_code = changes['tax_code']
    if role_changed or changes.get('is_active') is False:
        revoke_user_sessions(db, u)
    audit_admin(
        db,
        actor.id,
        'USER_UPDATE',
        u.id,
        {k: '***' if k == 'tax_code' else v for k, v in changes.items() if k != 'password'},
    )
    try:
        db.commit()
        db.refresh(u)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, 'Username hoặc email đã tồn tại') from exc
    return admin_user_dict(u)


@router.delete('/api/admin/users/{target_id}')
def admin_delete_user(
    target_id: uuid.UUID, actor: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)
):
    u = db.query(models.User).filter_by(id=target_id).with_for_update().first()
    if not u:
        raise HTTPException(404, 'Không tìm thấy tài khoản')
    if u.id == actor.id:
        raise HTTPException(409, 'Không thể tự xóa tài khoản')
    if u.role == 'ADMIN' and u.is_active and u.deleted_at is None:
        ensure_admin_remains(db, u)
    u.deleted_at = datetime.utcnow()
    u.is_active = False
    revoke_user_sessions(db, u)
    audit_admin(db, actor.id, 'USER_SOFT_DELETE', u.id, {})
    db.commit()
    return {'id': str(u.id), 'deleted_at': u.deleted_at}


@router.get('/api/admin/notification-policies')
def admin_notification_policies(
    actor: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)
):
    return [
        notification_policy_dict(p)
        for p in db.query(models.NotificationPolicy).order_by(models.NotificationPolicy.kind).all()
    ]


@router.patch('/api/admin/notification-policies/{kind}')
def update_notification_policy(
    kind: str,
    req: NotificationPolicyUpdate,
    actor: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    policy = db.query(models.NotificationPolicy).filter_by(kind=kind).with_for_update().first()
    if not policy:
        raise HTTPException(404, 'Không tìm thấy loại thông báo')
    changes = req.model_dump(exclude_unset=True)
    for key, value in changes.items():
        if value is None:
            raise HTTPException(422, 'Giá trị rỗng không hợp lệ')
        if key.endswith('_template'):
            validate_notification_template(value)
        setattr(policy, key, value)
    policy.version += 1
    policy.updated_at = datetime.utcnow()
    audit_admin(
        db,
        actor.id,
        'NOTIFICATION_POLICY_UPDATE',
        actor.id,
        {'kind': kind, 'version': policy.version, 'changes': changes},
    )
    db.commit()
    db.refresh(policy)
    return notification_policy_dict(policy)


@router.get('/api/admin/notification-policies/{kind}/preview')
def preview_notification_policy(
    kind: str, actor: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)
):
    policy = db.query(models.NotificationPolicy).filter_by(kind=kind).first()
    if not policy:
        raise HTTPException(404, 'Không tìm thấy loại thông báo')
    title, body = 'EduShift có cập nhật', 'Mở ứng dụng để xem thông báo.'
    return {
        'title': policy.title_template.replace('{title}', title).replace('{body}', body),
        'body': policy.body_template.replace('{title}', title).replace('{body}', body),
    }


@router.get('/api/admin/shifts')
def admin_shifts(user: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)):
    """Every shift, with only what the admin table shows: the full description made this megabytes."""
    applicants = (
        db.query(models.Application.shift_id, func.count().label('n'))
        .filter(models.Application.status != WITHDRAWN)
        .group_by(models.Application.shift_id)
        .subquery()
    )
    rows = (
        db.query(models.JobShift, func.coalesce(applicants.c.n, 0))
        .outerjoin(applicants, applicants.c.shift_id == models.JobShift.id)
        .options(joinedload(models.JobShift.employer))
        .order_by(models.JobShift.created_at.desc())
        .all()
    )
    return [
        {
            'id': str(shift.id),
            'title': shift.title,
            'location': shift.location,
            'start_time': utc_aware(shift.start_time),
            'end_time': utc_aware(shift.end_time),
            'hourly_rate': shift.hourly_rate,
            'required_workers': shift.required_workers,
            'status': shift.status,
            'employer_id': str(shift.employer_id),
            'company_name': shift.employer.display_name,
            'is_simulated': shift.employer.is_simulated,
            'applicants': count,
        }
        for shift, count in rows
    ]


@router.patch('/api/admin/employers/{employer_id}/verify')
def verify_employer(
    employer_id: uuid.UUID,
    req: VerificationUpdate,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    employer = db.query(models.Employer).filter(models.Employer.user_id == employer_id).first()
    if not employer:
        raise HTTPException(404, 'Không tìm thấy doanh nghiệp')
    if req.is_verified and not employer.tax_code and not employer.is_simulated:
        raise HTTPException(409, 'Doanh nghiệp chưa có mã số thuế nên chưa thể duyệt')
    employer.is_verified = req.is_verified
    db.add(
        build_notification(
            db,
            user_id=employer_id,
            title='Trạng thái xác minh doanh nghiệp',
            body='Doanh nghiệp đã được xác minh.'
            if req.is_verified
            else 'Trạng thái xác minh doanh nghiệp đã bị thu hồi.',
            kind='VERIFICATION',
        )
    )
    db.commit()
    return {'id': str(employer_id), 'is_verified': employer.is_verified}


@router.get('/api/admin/stats/weekly')
def admin_weekly_stats(
    weeks: int = Query(default=8, ge=2, le=26),
    include_simulated: bool = False,
    user: models.User = Depends(require_role('ADMIN')),
    db: Session = Depends(get_db),
):
    """New accounts and shifts per week, and the hiring funnel; demo businesses left out unless asked."""
    return admin_weekly(db, weeks, include_simulated)
