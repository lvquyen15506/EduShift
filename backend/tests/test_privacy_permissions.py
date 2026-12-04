"""Privacy and role-based permission audit tests for EduShift API."""

import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest


def test_privacy_and_permission_boundaries(verified_register):
    try:
        from app.database import SessionLocal, engine

        with engine.connect() as connection:
            connection.exec_driver_sql('SELECT 1')
    except Exception as exc:
        pytest.skip(f'PostgreSQL integration database unavailable: {exc}')

    from fastapi.testclient import TestClient

    from app.core.security import create_token, pwd_context
    from app.main import app
    from app.models import AdminAudit, Employer, Notification, User

    client = TestClient(app)
    marker = 'privacy_' + uuid.uuid4().hex[:10]
    created_usernames = []

    def register(role, suffix):
        username = marker + suffix
        payload = {'role': role, 'username': username, 'password': 'TestPass123!'}
        payload['full_name' if role == 'STUDENT' else 'company_name'] = username
        response = verified_register(client, payload)
        assert response.status_code == 201, response.text
        created_usernames.append(username)
        data = response.json()
        if role == 'EMPLOYER':
            db = SessionLocal()
            try:
                db.query(Employer).filter(Employer.user_id == data['user_id']).update({'is_verified': True})
                db.commit()
            finally:
                db.close()
        return data['user_id'], {'Authorization': 'Bearer ' + data['access_token']}

    try:
        student_a_id, student_a = register('STUDENT', '_student_a')
        _, student_b = register('STUDENT', '_student_b')
        employer_a_id, employer_a = register('EMPLOYER', '_employer_a')
        _, employer_b = register('EMPLOYER', '_employer_b')

        db = SessionLocal()
        try:
            admin_user = User(
                username=marker + '_admin',
                email=marker + '_admin@example.com',
                password_hash=pwd_context.hash('TestPass123!'),
                role='ADMIN',
            )
            db.add(admin_user)
            db.commit()
            db.refresh(admin_user)
            admin_id = admin_user.id
            created_usernames.append(admin_user.username)
        finally:
            db.close()

        # --- (a) Employer can never read student schedules or exact coordinates ---
        secret_lat, secret_lon = 21.028512, 105.854234
        secret_schedule_title = f'Lich_rieng_{marker}'
        assert (
            client.put(
                '/api/student/location',
                headers=student_a,
                json={'latitude': secret_lat, 'longitude': secret_lon},
            ).status_code
            == 200
        )

        now = datetime.now(UTC)
        study_start = (now + timedelta(days=5)).replace(hour=8, minute=0, second=0, microsecond=0)
        study_end = study_start + timedelta(hours=2)
        study_res = client.post(
            '/api/schedules',
            headers=student_a,
            json={
                'title': secret_schedule_title,
                'type': 'STUDY',
                'start_time': study_start.isoformat(),
                'end_time': study_end.isoformat(),
            },
        )
        assert study_res.status_code == 201, study_res.text
        study_schedule_id = study_res.json()['id']

        shift_start = (now + timedelta(days=6)).replace(hour=14, minute=0, second=0, microsecond=0)
        shift_end = shift_start + timedelta(hours=3)
        shift_res = client.post(
            '/api/shifts',
            headers=employer_a,
            json={
                'title': f'Ca_{marker}',
                'description': 'Ca kiểm thử quyền riêng tư',
                'location': 'Hà Nội',
                'start_time': shift_start.isoformat(),
                'end_time': shift_end.isoformat(),
                'hourly_rate': 40000,
                'required_workers': 2,
                'latitude': 21.0290,
                'longitude': 105.8550,
            },
        )
        assert shift_res.status_code == 201, shift_res.text
        shift_id = shift_res.json()['id']

        # Employer cannot access student-only schedule or location endpoints.
        assert client.get('/api/schedules', headers=employer_a).status_code == 403
        assert (
            client.post(
                '/api/schedules',
                headers=employer_a,
                json={
                    'title': 'X',
                    'type': 'FREE',
                    'start_time': shift_start.isoformat(),
                    'end_time': shift_end.isoformat(),
                },
            ).status_code
            == 403
        )
        assert client.post('/api/schedules/import', headers=employer_a, json={'items': []}).status_code == 403
        assert client.delete(f'/api/schedules/{study_schedule_id}', headers=employer_a).status_code == 403
        assert (
            client.put(
                '/api/student/location', headers=employer_a, json={'latitude': 21.0, 'longitude': 105.0}
            ).status_code
            == 403
        )
        assert client.get('/api/student/dashboard', headers=employer_a).status_code == 403
        assert client.get('/api/student/applications', headers=employer_a).status_code == 403

        # Employer dashboard, candidates, student profile, shift applications, and chat
        # must never expose student schedules or exact coordinates (only coarse distance band).
        emp_dash = client.get('/api/dashboard', headers=employer_a)
        assert emp_dash.status_code == 200
        emp_dash_text = json.dumps(emp_dash.json(), ensure_ascii=False)
        assert str(secret_lat) not in emp_dash_text and str(secret_lon) not in emp_dash_text
        assert secret_schedule_title not in emp_dash_text
        for cand in emp_dash.json()['top_candidates']:
            assert 'latitude' not in cand and 'longitude' not in cand and 'schedules' not in cand

        candidates_res = client.get(f'/api/candidates?shift_id={shift_id}', headers=employer_a)
        assert candidates_res.status_code == 200
        candidate_a = next(c for c in candidates_res.json() if c['id'] == student_a_id)
        assert (
            'latitude' not in candidate_a
            and 'longitude' not in candidate_a
            and 'schedules' not in candidate_a
        )
        assert any(r == 'Khoảng cách ước tính: dưới 5 km' for r in candidate_a['match_reasons'])
        candidates_text = json.dumps(candidates_res.json(), ensure_ascii=False)
        assert str(secret_lat) not in candidates_text and str(secret_lon) not in candidates_text
        assert secret_schedule_title not in candidates_text

        # Employer B cannot query Employer A's shift candidates.
        assert client.get(f'/api/candidates?shift_id={shift_id}', headers=employer_b).status_code == 404

        profile_res = client.get(f'/api/students/{student_a_id}/profile', headers=employer_a)
        assert profile_res.status_code == 200
        profile_json = profile_res.json()
        assert (
            'latitude' not in profile_json
            and 'longitude' not in profile_json
            and 'schedules' not in profile_json
        )
        profile_text = json.dumps(profile_json, ensure_ascii=False)
        assert str(secret_lat) not in profile_text and str(secret_lon) not in profile_text
        assert secret_schedule_title not in profile_text

        chat_res = client.post(
            '/api/chat', headers=employer_a, json={'message': 'Xem lịch học của sinh viên'}
        )
        assert chat_res.status_code == 200
        chat_text = json.dumps(chat_res.json(), ensure_ascii=False)
        assert secret_schedule_title not in chat_text
        assert all(src.get('type') != 'my_schedule' for src in chat_res.json()['sources'])

        # --- (b) Student cannot modify shifts or applications belonging to others ---
        # Student cannot create/modify shifts or invite/decide applications.
        assert (
            client.post(
                '/api/shifts',
                headers=student_a,
                json={
                    'title': 'Fake',
                    'location': 'HN',
                    'start_time': shift_start.isoformat(),
                    'end_time': shift_end.isoformat(),
                },
            ).status_code
            == 403
        )
        assert (
            client.patch(
                f'/api/shifts/{shift_id}/status', headers=student_a, json={'status': 'CLOSED'}
            ).status_code
            == 403
        )
        assert (
            client.post(
                f'/api/shifts/{shift_id}/invitations', headers=student_a, json={'student_id': student_a_id}
            ).status_code
            == 403
        )
        assert client.get(f'/api/shifts/{shift_id}/applications', headers=student_a).status_code == 403

        # Student A gets invited to a second shift so we can test invitation response isolation.
        invite_shift_res = client.post(
            '/api/shifts',
            headers=employer_a,
            json={
                'title': f'Invite_{marker}',
                'location': 'Hà Nội',
                'start_time': (shift_start + timedelta(days=1)).isoformat(),
                'end_time': (shift_end + timedelta(days=1)).isoformat(),
                'hourly_rate': 40000,
                'required_workers': 1,
            },
        )
        assert invite_shift_res.status_code == 201
        invite_shift_id = invite_shift_res.json()['id']
        inv_res = client.post(
            f'/api/shifts/{invite_shift_id}/invitations',
            headers=employer_a,
            json={'student_id': student_a_id},
        )
        assert inv_res.status_code == 201
        invitation_id = inv_res.json()['id']

        # Student B cannot respond to Student A's invitation.
        assert (
            client.patch(
                f'/api/applications/{invitation_id}/respond', headers=student_b, json={'accept': True}
            ).status_code
            == 404
        )
        assert (
            client.patch(
                f'/api/applications/{invitation_id}/respond', headers=student_b, json={'accept': False}
            ).status_code
            == 404
        )

        # Student A applies to shift_id; verify Student B cannot modify or review it.
        apply_res = client.post('/api/applications', headers=student_a, json={'shift_id': shift_id})
        assert apply_res.status_code == 201
        app_id = apply_res.json()['application_id']

        # Employer endpoints on applications reject students.
        assert client.patch(f'/api/applications/{app_id}/accept', headers=student_a).status_code == 403
        assert client.patch(f'/api/applications/{app_id}/accept', headers=student_b).status_code == 403
        assert client.patch(f'/api/applications/{app_id}/reject', headers=student_b).status_code == 403
        assert (
            client.post(
                f'/api/applications/{app_id}/cancel', headers=student_b, json={'reason': 'Không hợp lệ'}
            ).status_code
            == 403
        )
        assert (
            client.patch(
                f'/api/applications/{app_id}/leave-request', headers=student_b, json={'approve': True}
            ).status_code
            == 403
        )
        assert client.patch(f'/api/applications/{app_id}/complete', headers=student_b).status_code == 403

        # Accept Student A's application; check employer application list does not leak coords/schedules.
        assert client.patch(f'/api/applications/{app_id}/accept', headers=employer_a).status_code == 200
        shift_apps = client.get(f'/api/shifts/{shift_id}/applications', headers=employer_a)
        assert shift_apps.status_code == 200
        apps_text = json.dumps(shift_apps.json(), ensure_ascii=False)
        assert str(secret_lat) not in apps_text and str(secret_lon) not in apps_text
        assert secret_schedule_title not in apps_text

        # Student B cannot check-in, check-out, request leave, or review Student A's application.
        assert client.patch(f'/api/applications/{app_id}/check-in', headers=student_b).status_code == 404
        assert client.patch(f'/api/applications/{app_id}/check-out', headers=student_b).status_code == 404
        assert (
            client.post(
                f'/api/applications/{app_id}/leave-request',
                headers=student_b,
                json={'reason': 'Xin nghỉ thay người khác'},
            ).status_code
            == 404
        )
        assert (
            client.post(
                f'/api/applications/{app_id}/reviews',
                headers=student_b,
                json={'rating': 1, 'comment': 'Đánh giá trái phép'},
            ).status_code
            == 404
        )

        # Student B cannot delete Student A's schedule entry.
        assert client.delete(f'/api/schedules/{study_schedule_id}', headers=student_b).status_code == 404

        # Close shift_id; Student B (who never applied) cannot view a closed shift.
        assert (
            client.patch(
                f'/api/shifts/{shift_id}/status', headers=employer_a, json={'status': 'CLOSED'}
            ).status_code
            == 200
        )
        assert client.get(f'/api/shifts/{shift_id}', headers=student_b).status_code == 404
        assert client.get(f'/api/shifts/{shift_id}', headers=student_a).status_code == 200

        # --- (c) Admin-only endpoints reject student/employer tokens ---
        admin_endpoints = [
            ('GET', '/api/admin/dashboard', None),
            ('GET', '/api/admin/settings', None),
            ('PUT', '/api/admin/settings/brand_name', {'value': 'Hacked'}),
            ('GET', '/api/admin/users', None),
            (
                'POST',
                '/api/admin/users',
                {
                    'username': marker + '_x',
                    'email': marker + '_x@example.com',
                    'password': 'Password123!',
                    'role': 'ADMIN',
                    'name': 'Hacker',
                },
            ),
            ('GET', f'/api/admin/users/{student_a_id}', None),
            ('PATCH', f'/api/admin/users/{student_a_id}', {'is_active': False}),
            ('DELETE', f'/api/admin/users/{student_a_id}', None),
            ('GET', '/api/admin/notification-policies', None),
            ('PATCH', '/api/admin/notification-policies/MATCH', {'in_app_enabled': False}),
            ('GET', '/api/admin/notification-policies/MATCH/preview', None),
            ('GET', '/api/admin/shifts', None),
            ('PATCH', f'/api/admin/employers/{employer_a_id}/verify', {'is_verified': False}),
            ('GET', '/api/admin/plans', None),
            (
                'POST',
                '/api/admin/plans',
                {
                    'code': 'HACK',
                    'name': 'Hack Plan',
                    'post_limit': 10,
                    'price': 10000,
                    'duration_days': 30,
                },
            ),
            ('PATCH', f'/api/admin/plans/{uuid.uuid4()}', {'price': 1000}),
        ]
        for method, path, body in admin_endpoints:
            assert client.request(method, path, json=body).status_code == 401, (
                f'{method} {path} should require auth'
            )
            assert client.request(method, path, headers=student_a, json=body).status_code == 403, (
                f'{method} {path} must reject STUDENT'
            )
            assert client.request(method, path, headers=employer_a, json=body).status_code == 403, (
                f'{method} {path} must reject EMPLOYER'
            )

        # Sanity check: actual ADMIN token succeeds on admin dashboard.
        admin_headers = {'Authorization': 'Bearer ' + create_token(admin_user)}
        assert client.get('/api/admin/dashboard', headers=admin_headers).status_code == 200
    finally:
        db = SessionLocal()
        try:
            db.query(Notification).filter(Notification.body.contains(marker)).delete(
                synchronize_session=False
            )
            db.query(AdminAudit).filter(AdminAudit.actor_id == admin_id).delete(synchronize_session=False)
            for username in created_usernames:
                user = db.query(User).filter(User.username == username).first()
                if user:
                    db.delete(user)
            db.commit()
        finally:
            db.close()
