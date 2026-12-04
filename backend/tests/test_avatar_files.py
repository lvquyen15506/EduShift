"""Avatars are normalised image files on disk, never base64 in the database."""

import base64
import io
import uuid

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.database import SessionLocal
from app.main import app
from app.models import User
from app.scripts.migrate_avatars import migrate_avatars
from app.services import storage


@pytest.fixture
def media(tmp_path, monkeypatch):
    monkeypatch.setenv('MEDIA_ROOT', str(tmp_path))
    return tmp_path


def data_url(fmt: str, size=(300, 200), color=(10, 120, 200)) -> str:
    buffer = io.BytesIO()
    image = Image.new('RGB', size, color)
    exif = Image.Exif()
    exif[0x010F] = 'SecretCameraMaker'  # Make; must not survive re-encoding
    image.save(buffer, format=fmt, exif=exif.tobytes()) if fmt == 'JPEG' else image.save(buffer, format=fmt)
    mime = {'JPEG': 'jpeg', 'PNG': 'png', 'WEBP': 'webp'}[fmt]
    return f'data:image/{mime};base64,' + base64.b64encode(buffer.getvalue()).decode()


@pytest.fixture
def student(verified_register):
    client = TestClient(app)
    name = 'avatar_' + uuid.uuid4().hex[:8]
    registered = verified_register(
        client, {'role': 'STUDENT', 'username': name, 'full_name': 'Avatar Test', 'password': 'TestPass123!'}
    )
    assert registered.status_code == 201, registered.text
    body = registered.json()
    yield client, {'Authorization': f'Bearer {body["access_token"]}'}, body['user_id']
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == body['user_id']).first()
        if user:
            session.delete(user)
            session.commit()
    finally:
        session.close()


@pytest.mark.parametrize('fmt', ['JPEG', 'PNG', 'WEBP'])
def test_upload_is_square_webp_without_metadata(media, student, fmt):
    client, headers, user_id = student
    response = client.patch('/api/auth/avatar', headers=headers, json={'avatar_data': data_url(fmt)})
    assert response.status_code == 200, response.text
    url = response.json()['avatar_url']
    assert url.startswith(f'/api/media/users/{user_id}/') and url.endswith('.webp')

    served = client.get(url)
    assert served.status_code == 200
    assert 'immutable' in served.headers['cache-control']
    with Image.open(io.BytesIO(served.content)) as image:
        assert image.format == 'WEBP' and image.size == (256, 256)
        assert b'SecretCameraMaker' not in served.content

    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).one()
        assert user.avatar_data is None and user.avatar_key
    finally:
        session.close()


def test_replacing_and_removing_deletes_old_files(media, student):
    client, headers, _ = student
    first = client.patch('/api/auth/avatar', headers=headers, json={'avatar_data': data_url('PNG')})
    first_path = media / first.json()['avatar_url'].removeprefix('/api/media/')
    assert first_path.exists()

    second = client.patch(
        '/api/auth/avatar', headers=headers, json={'avatar_data': data_url('PNG', color=(1, 2, 3))}
    )
    second_path = media / second.json()['avatar_url'].removeprefix('/api/media/')
    assert second_path.exists() and not first_path.exists()

    removed = client.patch('/api/auth/avatar', headers=headers, json={'avatar_data': None})
    assert removed.status_code == 200 and removed.json()['avatar_url'] is None
    assert not second_path.exists()


def test_rejects_non_images_oversize_and_huge_dimensions(media, student, monkeypatch):
    client, headers, _ = student
    not_image = 'data:image/png;base64,' + base64.b64encode(b'<svg onload=alert(1)>').decode()
    assert (
        client.patch('/api/auth/avatar', headers=headers, json={'avatar_data': not_image}).status_code == 422
    )

    too_big = 'data:image/png;base64,' + base64.b64encode(b'\0' * (2 * 1024 * 1024 + 1)).decode()
    assert client.patch('/api/auth/avatar', headers=headers, json={'avatar_data': too_big}).status_code == 422

    monkeypatch.setattr('app.services.avatars.MAX_AVATAR_PIXELS', 100)
    huge = client.patch('/api/auth/avatar', headers=headers, json={'avatar_data': data_url('PNG')})
    assert huge.status_code == 422


def test_storage_refuses_keys_outside_media_root(media):
    with pytest.raises(ValueError):
        storage.get_storage().save('../escape.txt', b'x', 'text/plain')


def test_migrate_avatars_moves_legacy_data_and_is_idempotent(media, student):
    _, _, user_id = student
    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).one()
        user.avatar_data = data_url('JPEG')
        session.commit()
    finally:
        session.close()

    first = migrate_avatars()
    assert first['migrated'] >= 1
    second = migrate_avatars()
    assert second == {'migrated': 0, 'invalid_cleared': 0}

    session = SessionLocal()
    try:
        user = session.query(User).filter(User.id == user_id).one()
        assert user.avatar_data is None
        assert (media / user.avatar_key).exists()
    finally:
        session.close()
