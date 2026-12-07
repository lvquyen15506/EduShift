import inspect

from app import database


def test_get_db_cleans_up_on_event_loop():
    # Regression: a sync generator's cleanup ran in the worker thread pool and leaked
    # connections when clients disconnected under load (see app/database.py).
    assert inspect.isasyncgenfunction(database.get_db)


def test_pool_is_sized_for_thread_pool():
    pool = database.engine.pool
    assert pool.size() >= 10
    assert pool.timeout() <= 10


def test_auth_dependency_returns_connection_to_pool():
    import uuid

    from app.core.deps import current_user
    from app.core.security import create_token
    from app.models import User

    marker = uuid.uuid4().hex[:10]
    db = database.SessionLocal()
    try:
        user = User(
            username='pool_' + marker, email=marker + '@example.com', password_hash='x', role='STUDENT'
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        token = create_token(user)
        auth_db = database.SessionLocal()
        try:
            found = current_user('Bearer ' + token, auth_db)
            assert found is not None and found.id == user.id
            # No transaction (and so no pooled connection) is held after auth...
            assert not auth_db.in_transaction()
            # ...and the loaded user is still usable without a reload.
            assert found.username == 'pool_' + marker
        finally:
            auth_db.close()
        db.delete(user)
        db.commit()
    finally:
        db.close()
