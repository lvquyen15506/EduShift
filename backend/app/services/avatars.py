"""Avatar processing: validate the upload, normalise it and keep only a file key in the DB."""

import base64
import binascii
import hashlib
import io
import re

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError

from .. import models
from .storage import get_storage

AVATAR_SIZE = 256
MAX_AVATAR_BYTES = 2 * 1024 * 1024
MAX_AVATAR_PIXELS = 40_000_000  # ~6300x6300; larger images are refused before decoding
ALLOWED_FORMATS = {'JPEG', 'PNG', 'WEBP'}
DATA_URL_RE = re.compile(r'data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)')


def decode_data_url(value: str) -> bytes:
    match = DATA_URL_RE.fullmatch(value)
    if not match:
        raise HTTPException(422, 'Ảnh đại diện phải là JPEG, PNG hoặc WebP')
    try:
        return base64.b64decode(match.group(2), validate=True)
    except binascii.Error:
        raise HTTPException(422, 'Dữ liệu ảnh không hợp lệ') from None


def normalise_avatar(raw: bytes) -> bytes:
    """Return a 256x256 WebP without metadata, or raise 422 for anything that is not a safe image."""
    if len(raw) > MAX_AVATAR_BYTES:
        raise HTTPException(422, 'Ảnh đại diện tối đa 2 MB')
    try:
        with Image.open(io.BytesIO(raw)) as probe:
            if probe.format not in ALLOWED_FORMATS:
                raise HTTPException(422, 'Ảnh đại diện phải là JPEG, PNG hoặc WebP')
            if probe.width * probe.height > MAX_AVATAR_PIXELS:
                raise HTTPException(422, 'Ảnh có kích thước quá lớn')
        with Image.open(io.BytesIO(raw)) as image:
            image.load()
            image = ImageOps.exif_transpose(image)
            image = image.convert('RGBA' if image.mode in ('RGBA', 'LA', 'P') else 'RGB')
            image = ImageOps.fit(image, (AVATAR_SIZE, AVATAR_SIZE), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            # Re-encoding drops EXIF/GPS and any payload appended to the original file.
            image.save(out, format='WEBP', quality=85, method=4)
            return out.getvalue()
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(422, 'Dữ liệu ảnh không hợp lệ') from None


def avatar_key_for(user_id, data: bytes) -> str:
    return f'users/{user_id}/{hashlib.sha256(data).hexdigest()[:16]}.webp'


def set_user_avatar(user: models.User, raw: bytes | None) -> None:
    """Store (or clear) the user's avatar file. The caller commits the session."""
    storage = get_storage()
    old_key = user.avatar_key
    if raw is None:
        user.avatar_key = None
    else:
        data = normalise_avatar(raw)
        key = avatar_key_for(user.id, data)
        storage.save(key, data, 'image/webp')
        user.avatar_key = key
    user.avatar_data = None
    if old_key and old_key != user.avatar_key:
        storage.delete(old_key)


def avatar_url(user: models.User | None) -> str | None:
    if not user or not user.avatar_key:
        return None
    return get_storage().url(user.avatar_key)
