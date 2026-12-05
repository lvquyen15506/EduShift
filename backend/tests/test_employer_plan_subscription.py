import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

from app.database import SessionLocal
from app.models import Employer, EmployerSubscription, JobShift, User


def test_plan_view_counts_existing_shifts_and_survives_concurrent_first_calls(verified_register):
    """Viewing the plan first must not reset Free usage or fail when two requests race."""
    from fastapi.testclient import TestClient

    from app.main import app

    client = TestClient(app)
    marker = 'planview_' + uuid.uuid4().hex[:10]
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
        # An employer that posted shifts before plans existed has no subscription row yet.
        session.query(Employer).filter(Employer.user_id == user_id).update({'is_verified': True})
        start = datetime.utcnow() + timedelta(days=4)
        session.add_all(
            [
                JobShift(
                    employer_id=user_id,
                    title=f'{marker} legacy {index}',
                    location='Hà Nội',
                    start_time=start,
                    end_time=start + timedelta(hours=2),
                    hourly_rate=30000,
                    required_workers=1,
                    status='OPEN',
                )
                for index in range(3)
            ]
        )
        session.query(EmployerSubscription).filter(EmployerSubscription.employer_id == user_id).delete()
        session.commit()

        with ThreadPoolExecutor(max_workers=4) as pool:
            responses = list(pool.map(lambda _: client.get('/api/employer/plan', headers=headers), range(4)))
        assert [response.status_code for response in responses] == [200] * 4, [r.text for r in responses]
        for response in responses:
            assert response.json()['posts_used'] == 3
            assert response.json()['posts_remaining'] == 2
    finally:
        user = session.query(User).filter(User.id == user_id).first()
        if user:
            session.delete(user)
            session.commit()
        session.close()
