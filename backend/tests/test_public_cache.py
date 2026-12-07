from fastapi.testclient import TestClient

from app.core import public_cache
from app.database import SessionLocal
from app.main import app
from app.models import SystemSetting


def test_cached_value_is_reused_until_cleared():
    calls = []

    def build():
        calls.append(1)
        return len(calls)

    assert public_cache.cached(('t',), build) == 1
    assert public_cache.cached(('t',), build) == 1
    public_cache.clear()
    assert public_cache.cached(('t',), build) == 2


def test_commit_touching_public_models_invalidates_cache():
    client = TestClient(app)
    db = SessionLocal()
    try:
        row = db.query(SystemSetting).filter_by(is_public=True).first()
        if row is None:
            row = SystemSetting(key='cache_probe', value='a', is_public=True)
            db.add(row)
            db.commit()
        key, original = row.key, row.value
        assert client.get('/api/public/settings').json()[key] == original
        row.value = 'changed-' + str(original)
        db.commit()
        assert client.get('/api/public/settings').json()[key] == 'changed-' + str(original)
        row.value = original
        db.commit()
    finally:
        db.close()
