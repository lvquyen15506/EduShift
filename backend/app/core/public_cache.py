"""Short-lived in-process cache for anonymous, identical-for-everyone responses.

The landing page's public endpoints were ~20% of API CPU under load although their
output is the same for every visitor. Entries live PUBLIC_CACHE_SECONDS (default 10s)
and are dropped as soon as a commit in this process touches the models they read.
With several workers, another worker may serve data up to that TTL old.
"""

import os
import threading
import time
from collections.abc import Callable
from typing import Any

from sqlalchemy import event
from sqlalchemy.orm import Session

from .. import models

_WATCHED = (models.JobShift, models.Employer, models.Application, models.SystemSetting, models.EmployerPlan)
_lock = threading.Lock()
_entries: dict[tuple, tuple[float, Any]] = {}


def _ttl() -> float:
    return float(os.getenv('PUBLIC_CACHE_SECONDS', '10'))


def cached(key: tuple, build: Callable[[], Any]) -> Any:
    ttl = _ttl()
    if ttl <= 0:
        return build()
    now = time.monotonic()
    with _lock:
        hit = _entries.get(key)
        if hit and hit[0] > now:
            return hit[1]
    value = build()
    with _lock:
        _entries[key] = (now + ttl, value)
    return value


def clear() -> None:
    with _lock:
        _entries.clear()


@event.listens_for(Session, 'before_flush')
def _mark_public_change(session: Session, _flush_context, _instances) -> None:
    for obj in (*session.new, *session.dirty, *session.deleted):
        if isinstance(obj, _WATCHED):
            session.info['public_cache_dirty'] = True
            return


@event.listens_for(Session, 'after_commit')
def _clear_on_commit(session: Session) -> None:
    if session.info.pop('public_cache_dirty', False):
        clear()
