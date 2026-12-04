"""File storage for user uploads.

Only a local-disk backend exists today. Code outside this module uses
get_storage() and the Storage interface, so an S3-compatible backend can be
added later by implementing the same three methods and selecting it with
STORAGE_BACKEND.
"""

import os
from pathlib import Path
from typing import Protocol

MEDIA_URL_PREFIX = '/api/media'
DEFAULT_MEDIA_ROOT = Path(__file__).resolve().parents[2] / 'media'


class Storage(Protocol):
    def save(self, key: str, data: bytes, content_type: str) -> None: ...

    def delete(self, key: str) -> None: ...

    def url(self, key: str) -> str: ...


class LocalStorage:
    """Stores files under MEDIA_ROOT; the API serves them at /api/media/<key>."""

    def __init__(self, root: Path):
        self.root = root

    def local_path(self, key: str) -> Path:
        return self._path(key)

    def _path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if not path.is_relative_to(self.root.resolve()):
            raise ValueError('Storage key escapes the media root')
        return path

    def save(self, key: str, data: bytes, content_type: str) -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + '.tmp')
        tmp.write_bytes(data)
        tmp.replace(path)

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)

    def url(self, key: str) -> str:
        return f'{MEDIA_URL_PREFIX}/{key}'


def media_root() -> Path:
    return Path(os.getenv('MEDIA_ROOT') or DEFAULT_MEDIA_ROOT)


def get_storage() -> Storage:
    backend = os.getenv('STORAGE_BACKEND', 'local').strip().lower()
    if backend != 'local':
        raise RuntimeError(f'Unsupported STORAGE_BACKEND: {backend}')
    return LocalStorage(media_root())
