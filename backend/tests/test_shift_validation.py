import uuid
from datetime import UTC, datetime, timedelta

from app.database import SessionLocal
from app.models import Employer, EmployerSubscription, User


def test_create_shift_rejects_invalid_data_without_using_quota(verified_register):
    """The API must enforce the same rules as the web form, even when called directly."""
    from fastapi.testclient import TestClient

    from app.main import app

    client = TestClient(app)
    marker = 'shiftval_' + uuid.uuid4().hex[:10]
    registered = verified_register(
        client,
        {
            'role': 'EMPLOYER',
            'username': marker,
            'company_name': marker,
            'password': 'TestPass123!',
        },
    )
    assert registered.status_code == 201, registered.text
    user_id = registered.json()['user_id']
    headers = {'Authorization': f'Bearer {registered.json()["access_token"]}'}
    session = SessionLocal()
    try:
        session.query(Employer).filter(Employer.user_id == user_id).update({'is_verified': True})
        session.commit()
        start = datetime.now(UTC) + timedelta(days=2)
        valid = {
            'title': marker,
            'location': 'Quận 1',
            'start_time': start.isoformat(),
            'end_time': (start + timedelta(hours=3)).isoformat(),
            'hourly_rate': 30000,
            'required_workers': 1,
        }
        past = datetime(2020, 1, 1, 8, tzinfo=UTC)
        invalid_cases = {
            'negative wage': {'hourly_rate': -1000},
            'blank title': {'title': '   '},
            'blank location': {'location': ''},
            'end before start': {'end_time': (start - timedelta(hours=1)).isoformat()},
            'start in the past': {
                'start_time': past.isoformat(),
                'end_time': (past + timedelta(hours=2)).isoformat(),
            },
        }
        for name, change in invalid_cases.items():
            body = {key: value for key, value in {**valid, **change}.items() if value is not None}
            response = client.post('/api/shifts', headers=headers, json=body)
            assert response.status_code == 422, f'{name}: {response.status_code} {response.text}'

        session.expire_all()
        subscription = (
            session.query(EmployerSubscription).filter(EmployerSubscription.employer_id == user_id).first()
        )
        assert subscription is None or subscription.posts_used == 0, 'rejected shifts must not use Free quota'

        created = client.post('/api/shifts', headers=headers, json={**valid, 'title': '  ' + marker + '  '})
        assert created.status_code == 201, created.text
        assert created.json()['title'] == marker
    finally:
        user = session.query(User).filter(User.id == user_id).first()
        if user:
            session.delete(user)
            session.commit()
        session.close()
