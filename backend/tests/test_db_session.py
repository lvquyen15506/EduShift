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
