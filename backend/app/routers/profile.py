import base64
import binascii
import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models
from ..core.deps import get_db, user_or_401
from ..schemas.profile import AvatarUpdate, ProfileUpdate
from ..services.profile import account_dict

router = APIRouter()


@router.patch('/api/auth/profile')
def update_profile(
    req: ProfileUpdate, user: models.User = Depends(user_or_401), db: Session = Depends(get_db)
):
    updates = req.model_dump(exclude_unset=True)
    role_fields = {
        'STUDENT': {'full_name', 'phone', 'university', 'major', 'skills'},
        'EMPLOYER': {'company_name', 'phone', 'address'},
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
    if req.avatar_data is None:
        user.avatar_data = None
    else:
        match = re.fullmatch(r'data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)', req.avatar_data)
        if not match:
            raise HTTPException(422, 'Ảnh đại diện phải là JPEG, PNG hoặc WebP')
        try:
            image_bytes = base64.b64decode(match.group(2), validate=True)
        except binascii.Error:
            raise HTTPException(422, 'Dữ liệu ảnh không hợp lệ') from None
        mime = match.group(1)
        valid_image = (
            (mime == 'jpeg' and image_bytes.startswith(bytes.fromhex('ffd8ff')))
            or (mime == 'png' and image_bytes.startswith(bytes.fromhex('89504e470d0a1a0a')))
            or (mime == 'webp' and image_bytes.startswith(b'RIFF') and image_bytes[8:12] == b'WEBP')
        )
        if not valid_image or len(image_bytes) > 700_000:
            raise HTTPException(422, 'Ảnh không hợp lệ hoặc vượt quá 700 KB')
        user.avatar_data = req.avatar_data
    db.commit()
    db.refresh(user)
    return account_dict(user)
