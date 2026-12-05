"""Serve uploaded files. Mounted under /api so the existing /api reverse proxy covers it."""

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from ..services.storage import LocalStorage, get_storage

router = APIRouter()


@router.get('/api/media/{key:path}', include_in_schema=False)
def get_media(key: str):
    storage = get_storage()
    if not isinstance(storage, LocalStorage):  # other backends would redirect to their own URL
        raise HTTPException(404, 'Không tìm thấy tệp')
    try:
        path = storage.local_path(key)
    except ValueError:
        raise HTTPException(404, 'Không tìm thấy tệp') from None
    if not path.is_file():
        raise HTTPException(404, 'Không tìm thấy tệp')
    # File names contain a content hash, so a cached copy never goes stale.
    return FileResponse(
        path,
        media_type='image/webp' if path.suffix == '.webp' else None,
        headers={'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff'},
    )
