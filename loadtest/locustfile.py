"""EduShift load profile. API host: --host http://localhost:8000 ; WEB_HOST env for the Next.js server.

Mix (by user weight): 50% anonymous visitors, 40% students, 10% employers.
Accounts come from seed_load.py (password LoadTest123).
"""

import itertools
import os
import random

from locust import HttpUser, between, task

PASSWORD = 'LoadTest123'
STUDENTS = int(os.getenv('LT_STUDENTS', '300'))
EMPLOYERS = int(os.getenv('LT_EMPLOYERS', '30'))
WEB_HOST = os.getenv('WEB_HOST', 'http://localhost:3000')
_student_ids = itertools.cycle(range(1, STUDENTS + 1))
_employer_ids = itertools.cycle(range(1, EMPLOYERS + 1))


class Visitor(HttpUser):
    weight = 5
    wait_time = between(2, 6)

    @task(5)
    def public_shifts(self):
        self.client.get('/api/public/shifts', name='GET /api/public/shifts')

    @task(2)
    def plans(self):
        self.client.get('/api/plans')
        self.client.get('/api/public/settings')

    @task(2)
    def landing_page(self):
        self.client.get(f'{WEB_HOST}/', name='WEB /')

    @task(1)
    def legal_page(self):
        self.client.get(f'{WEB_HOST}/login', name='WEB /login')


class _Authed(HttpUser):
    abstract = True
    username = ''

    def on_start(self):
        r = self.client.post(
            '/api/auth/login',
            json={'identifier': self.username, 'password': PASSWORD, 'client': 'mobile'},
            name='POST /api/auth/login',
        )
        token = r.json().get('access_token') if r.ok else None
        self.client.headers['Authorization'] = f'Bearer {token}'


class Student(_Authed):
    weight = 4
    wait_time = between(2, 6)

    def on_start(self):
        self.username = f'lt-s{next(_student_ids):04d}'
        super().on_start()
        self.shift_ids = []

    @task(4)
    def dashboard(self):
        self.client.get('/api/student/dashboard')

    @task(4)
    def browse_shifts(self):
        r = self.client.get('/api/shifts?status=OPEN', name='GET /api/shifts')
        if r.ok:
            data = r.json()
            items = data if isinstance(data, list) else data.get('items', [])
            self.shift_ids = [s['id'] for s in items if 'id' in s][:50]

    @task(2)
    def shift_detail(self):
        if self.shift_ids:
            self.client.get(f'/api/shifts/{random.choice(self.shift_ids)}', name='GET /api/shifts/{id}')

    @task(3)
    def notifications(self):
        self.client.get('/api/notifications')

    @task(2)
    def applications(self):
        self.client.get('/api/student/applications')

    @task(1)
    def apply(self):
        if self.shift_ids:
            with self.client.post(
                '/api/applications',
                json={'shift_id': random.choice(self.shift_ids)},
                name='POST /api/applications',
                catch_response=True,
            ) as r:
                if r.status_code in (200, 201, 400, 409):
                    r.success()  # duplicate/closed applications are expected business errors

    @task(1)
    def me(self):
        self.client.get('/api/auth/me')


class Employer(_Authed):
    weight = 1
    wait_time = between(3, 8)

    def on_start(self):
        self.username = f'lt-e{next(_employer_ids):03d}'
        super().on_start()

    @task(3)
    def dashboard(self):
        self.client.get('/api/dashboard')

    @task(3)
    def shifts(self):
        self.client.get('/api/shifts', name='GET /api/shifts (employer)')

    @task(1)
    def plan(self):
        self.client.get('/api/employer/plan')

    @task(2)
    def notifications(self):
        self.client.get('/api/notifications')

    @task(1)
    def candidates(self):
        self.client.get('/api/candidates')
