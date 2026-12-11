from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models
from ..core.deps import get_db, user_or_401
from ..core.tax_code import SIMULATED_TAX_CODE
from ..schemas.profile import AvatarUpdate, ProfileUpdate
from ..services.avatars import decode_data_url, set_user_avatar
from ..services.profile import account_dict

router = APIRouter()


@router.patch('/api/auth/profile')
def update_profile(
    req: ProfileUpdate, user: models.User = Depends(user_or_401), db: Session = Depends(get_db)
):
    updates = req.model_dump(exclude_unset=True)
    role_fields = {
        'STUDENT': {'full_name', 'phone', 'university', 'major', 'skills'},
        'EMPLOYER': {'company_name', 'phone', 'address', 'tax_code'},
        'ADMIN': set(),
    }
    allowed = {'username', 'email'} | role_fields.get(user.role, set())
    if set(updates) - allowed:
        raise HTTPException(422, 'Trường thông tin không thể chỉnh sửa')
    if 'username' in updates:
        username = (updates['username'] or '').strip() or None
        if (
            username
            and db.query(models.User)
            .filter(models.User.username == username, models.User.id != user.id)
            .first()
        ):
            raise HTTPException(409, 'Tên đăng nhập đã được sử dụng')
        user.username = username
    if 'email' in updates:
        email = str(updates['email']) if updates['email'] else None
        if (
            email
            and db.query(models.User).filter(models.User.email == email, models.User.id != user.id).first()
        ):
            raise HTTPException(409, 'Email đã được sử dụng')
        user.email = email
    if not user.username and not user.email:
        raise HTTPException(422, 'Cần giữ ít nhất email hoặc tên đăng nhập')
    profile = user.student_profile or user.employer_profile
    if profile:
        if user.role == 'EMPLOYER' and profile.is_simulated and updates.get('tax_code'):
            raise HTTPException(409, SIMULATED_TAX_CODE)
        if (
            user.role == 'EMPLOYER'
            and profile.is_verified
            and profile.tax_code
            and updates.get('tax_code', profile.tax_code) != profile.tax_code
        ):
            # The approval was given for this business, not for another one.
            raise HTTPException(409, 'Doanh nghiệp đã được duyệt. Hãy liên hệ hỗ trợ để đổi mã số thuế.')
        for field in role_fields[user.role] & set(updates):
            value = updates[field]
            value = value.strip() if isinstance(value, str) else value
            if field in {'full_name', 'company_name'} and not value:
                raise HTTPException(422, 'Tên hiển thị không được để trống')
            setattr(profile, field, value)
    db.commit()
    db.refresh(user)
    return account_dict(user)


@router.patch('/api/auth/avatar')
def update_avatar(req: AvatarUpdate, user: models.User = Depends(user_or_401), db: Session = Depends(get_db)):
    raw = None if req.avatar_data is None else decode_data_url(req.avatar_data)
    set_user_avatar(user, raw)
    db.commit()
    db.refresh(user)
    return account_dict(user)
