"""Move avatars stored as base64 data URLs (users.avatar_data) into file storage.

Idempotent and safe to re-run: only rows that still have avatar_data are touched,
and each row is committed on its own. Unreadable images are cleared and reported.

    python -m app.scripts.migrate_avatars
"""

import logging

from fastapi import HTTPException

from .. import models
from ..database import SessionLocal
from ..services.avatars import decode_data_url, set_user_avatar

logger = logging.getLogger(__name__)
BATCH_SIZE = 100


def migrate_avatars() -> dict[str, int]:
    counts = {'migrated': 0, 'invalid_cleared': 0}
    db = SessionLocal()
    try:
        while True:
            users = (
                db.query(models.User)
                .filter(models.User.avatar_data.isnot(None))
                .order_by(models.User.id)
                .limit(BATCH_SIZE)
                .all()
            )
            if not users:
                break
            for user in users:
                try:
                    set_user_avatar(user, decode_data_url(user.avatar_data))
                    counts['migrated'] += 1
                except HTTPException as exc:
                    logger.warning('User %s: avatar not migrated (%s); clearing it', user.id, exc.detail)
                    user.avatar_data = None
                    counts['invalid_cleared'] += 1
                db.commit()
    finally:
        db.close()
    return counts


def main() -> None:
    logging.basicConfig(level=logging.INFO, format='%(levelname)s %(message)s')
    logger.info('Avatar migration finished: %s', migrate_avatars())


if __name__ == '__main__':
    main()
