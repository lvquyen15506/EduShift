"""Week-by-week numbers behind the admin and employer dashboard charts."""

import uuid
from datetime import date, datetime, timedelta

import pytest

from app.services.stats import week_starts


def test_week_starts_are_vietnam_mondays_ending_with_this_week():
    # Sunday 2026-12-13 20:00 UTC is already Monday 2026-12-14 in Vietnam.
    starts = week_starts(3, now=datetime(2026, 12, 13, 20, 0))
    assert starts == [date(2026, 11, 30), date(2026, 12, 7), date(2026, 12, 14)]
    assert all(day.weekday() == 0 for day in starts)


@pytest.fixture
def api():
    try:
        from app.database import SessionLocal, engine

        with engine.connect() as connection:
            connection.exec_driver_sql('SELECT 1')
    except Exception as exc:
        pytest.skip(f'PostgreSQL integration database unavailable: {exc}')

    from fastapi.testclient import TestClient

    from app.core.security import create_token, pwd_context
    from app.main import app
    from app.models import AdminAudit, User

    marker = 'weekly_' + uuid.uuid4().hex[:12]
    session = SessionLocal()
    admin = User(username=marker + '_admin', role='ADMIN', password_hash=pwd_context.hash('TestPass123!'))
    session.add(admin)
    session.commit()
    client = TestClient(app)
    headers = {'Authorization': 'Bearer ' + create_token(admin)}

    def create(role, suffix, **extra):
        name = marker + suffix
        body = {'username': name, 'email': name + '@example.com', 'password': 'TestPass123!', 'name': name}
        response = client.post('/api/admin/users', headers=headers, json={**body, 'role': role, **extra})
        assert response.status_code == 201, response.text
        return response.json()['id']

    def login(user_id):
        session.expire_all()
        return {'Authorization': 'Bearer ' + create_token(session.get(User, uuid.UUID(user_id)))}

    try:
        yield client, headers, create, login, session
    finally:
        session.rollback()
        session.query(AdminAudit).filter_by(actor_id=admin.id).delete()
        for user in session.query(User).filter(User.username.startswith(marker, autoescape=True)):
            session.delete(user)
        session.commit()
        session.close()


def _totals(weeks, key):
    return sum(week[key] for week in weeks)


def test_admin_weekly_leaves_demo_businesses_out_unless_asked(api):
    client, admin, create, login, _ = api

    def stats(**params):
        response = client.get('/api/admin/stats/weekly', headers=admin, params=params)
        assert response.status_code == 200, response.text
        return response.json()

    real_before, all_before = stats(), stats(include_simulated='true')
    assert len(real_before['weeks']) == 8
    create('STUDENT', '_s')
    demo = create('EMPLOYER', '_demo', is_simulated=True)
    start = datetime.utcnow() + timedelta(days=3)
    posted = client.post(
        '/api/shifts',
        headers=login(demo),
        json={
            'title': 'Ca demo',
            'location': 'Hà Nội',
            'start_time': start.isoformat() + 'Z',
            'end_time': (start + timedelta(hours=3)).isoformat() + 'Z',
            'required_workers': 1,
        },
    )
    assert posted.status_code == 201, posted.text
    real, everything = stats(), stats(include_simulated='true')
    assert _totals(real['weeks'], 'students') == _totals(real_before['weeks'], 'students') + 1
    assert _totals(real['weeks'], 'employers') == _totals(real_before['weeks'], 'employers')
    assert _totals(real['weeks'], 'shifts') == _totals(real_before['weeks'], 'shifts')
    assert _totals(everything['weeks'], 'employers') == _totals(all_before['weeks'], 'employers') + 1
    assert _totals(everything['weeks'], 'shifts') == _totals(all_before['weeks'], 'shifts') + 1
    assert real['include_simulated'] is False and everything['include_simulated'] is True


def test_employer_weekly_counts_seats_filled_and_the_funnel(api):
    client, _, create, login, session = api
    from app.models import Application, JobShift

    employer = create('EMPLOYER', '_e', is_simulated=True)
    students = [create('STUDENT', f'_s{index}') for index in range(3)]
    start = datetime.utcnow() - timedelta(hours=2)
    shift = JobShift(
        employer_id=uuid.UUID(employer),
        title='Ca đã qua',
        description='',
        location='Hà Nội',
        start_time=start,
        end_time=start + timedelta(hours=1),
        hourly_rate=30000,
        required_workers=2,
        required_skills='',
        status='OPEN',
    )
    session.add(shift)
    session.flush()
    for student, status in zip(students, ['COMPLETED', 'PENDING', 'WITHDRAWN'], strict=True):
        session.add(
            Application(student_id=uuid.UUID(student), shift_id=shift.id, status=status, match_score=70)
        )
    session.commit()

    response = client.get('/api/employer/stats/weekly', headers=login(employer))
    assert response.status_code == 200, response.text
    data = response.json()
    assert _totals(data['weeks'], 'seats') == 2
    assert _totals(data['weeks'], 'filled') == 1
    assert data['funnel'] == {'applied': 2, 'accepted': 1, 'completed': 1}
    assert client.get('/api/employer/stats/weekly', headers=login(students[0])).status_code == 403
