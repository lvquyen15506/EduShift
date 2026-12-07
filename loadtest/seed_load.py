"""Seed load-test data: N students (lt-s0001..), M employers (lt-e001..) with K open shifts each.

Run inside an API container with this folder mounted, e.g.
  docker compose run --rm -v "$PWD/loadtest:/loadtest" api python /loadtest/seed_load.py
Never run against production.
"""

import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, '/app')

from app import models  # noqa: E402
from app.core.security import pwd_context  # noqa: E402
from app.database import SessionLocal  # noqa: E402

PASSWORD = 'LoadTest123'
STUDENTS = int(os.getenv('LT_STUDENTS', '300'))
EMPLOYERS = int(os.getenv('LT_EMPLOYERS', '30'))
SHIFTS_PER_EMPLOYER = int(os.getenv('LT_SHIFTS', '10'))


def main() -> None:
    db = SessionLocal()
    password_hash = pwd_context.hash(PASSWORD)
    existing = {u for (u,) in db.query(models.User.username).filter(models.User.username.like('lt-%'))}
    now = datetime.utcnow()
    for i in range(1, STUDENTS + 1):
        name = f'lt-s{i:04d}'
        if name in existing:
            continue
        user = models.User(username=name, email=f'{name}@load.test', password_hash=password_hash, role='STUDENT')
        db.add(user)
        db.flush()
        db.add(
            models.Student(
                user_id=user.id,
                full_name=f'Sinh viên {i}',
                university='Đại học Load Test',
                major='CNTT',
                skills='Phục vụ,Giao tiếp',
            )
        )
    for i in range(1, EMPLOYERS + 1):
        name = f'lt-e{i:03d}'
        if name in existing:
            continue
        user = models.User(username=name, email=f'{name}@load.test', password_hash=password_hash, role='EMPLOYER')
        db.add(user)
        db.flush()
        db.add(models.Employer(user_id=user.id, company_name=f'Cửa hàng {i}', address='Hà Nội', is_verified=True))
        for k in range(SHIFTS_PER_EMPLOYER):
            start = now + timedelta(days=1 + k % 14, hours=k % 8)
            db.add(
                models.JobShift(
                    employer_id=user.id,
                    title=f'Ca load test {i}-{k}',
                    description='Ca làm phục vụ kiểm thử tải.',
                    location='Hà Nội',
                    start_time=start,
                    end_time=start + timedelta(hours=4),
                    hourly_rate=40000 + 1000 * k,
                    required_workers=3,
                    required_skills='Phục vụ',
                    status='OPEN',
                )
            )
    db.commit()
    print(f'seeded students={STUDENTS} employers={EMPLOYERS} shifts/employer={SHIFTS_PER_EMPLOYER}')


if __name__ == '__main__':
    main()
