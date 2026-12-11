import json
import uuid

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from .. import models

DEFAULT_SYSTEM_SETTINGS = {
    'brand_name': ('EduShift', 'branding', True),
    'brand_tagline': ('Đúng người, đúng ca', 'branding', True),
    'brand_logo_url': ('', 'branding', True),
    'brand_primary_color': ('#B10E6B', 'branding', True),
    'seo_title': ('EduShift · Đúng người, đúng ca', 'seo', True),
    'seo_description': ('Nền tảng kết nối việc làm part-time theo lịch học.', 'seo', True),
    'seo_keywords': ('việc làm part-time, sinh viên, ca làm, EduShift', 'seo', True),
    'seo_og_image': ('', 'seo', True),
    'landing_hero_title': ('Tìm đúng người. Nhận đúng ca.', 'landing', True),
    'landing_hero_description': ('Kết nối sinh viên với các ca làm phù hợp lịch học.', 'landing', True),
    'landing_maintenance': ('false', 'landing', True),
}


def setting_dict(item: models.SystemSetting):
    return {
        'key': item.key,
        'value': item.value,
        'group_name': item.group_name,
        'is_public': item.is_public,
        'updated_at': item.updated_at.isoformat() if item.updated_at else None,
    }


def admin_user_dict(u: models.User):
    return {
        'id': str(u.id),
        'name': u.student_profile.full_name
        if u.student_profile
        else u.employer_profile.company_name
        if u.employer_profile
        else u.username or u.email,
        'username': u.username,
        'email': u.email,
        'role': u.role,
        'created_at': u.created_at.isoformat(),
        'is_verified': u.employer_profile.is_verified if u.employer_profile else None,
        'tax_code': u.employer_profile.tax_code if u.employer_profile else None,
        'is_simulated': bool(u.employer_profile and u.employer_profile.is_simulated),
        'is_active': u.is_active,
        'deleted_at': u.deleted_at,
    }


def audit_admin(db: Session, actor_id: uuid.UUID, action: str, target_id: uuid.UUID | str, detail: dict):
    db.add(
        models.AdminAudit(
            actor_id=actor_id,
            action=action,
            target_id=str(target_id),
            detail=json.dumps(detail, ensure_ascii=False, default=str),
        )
    )


def ensure_admin_remains(db: Session, target: models.User):
    if target.role == 'ADMIN' and target.is_active and target.deleted_at is None:
        db.execute(text('SELECT pg_advisory_xact_lock(8829101)'))
        active_count = db.query(models.User).filter_by(role='ADMIN', is_active=True, deleted_at=None).count()
        if active_count <= 1:
            raise HTTPException(409, 'Không thể vô hiệu hóa admin cuối cùng')
