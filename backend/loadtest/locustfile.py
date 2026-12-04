"""Locust load test script for EduShift API.

Exercises:
- User login (POST /api/auth/login)
- Student shift suggestions & matching (GET /api/student/dashboard, GET /api/shifts/{id})
- Public shifts listing (GET /api/public/shifts)
"""

import os
from locust import HttpUser, between, task


STUDENT_IDENTIFIER = os.getenv('EDUSHIFT_STUDENT_IDENTIFIER', 'sv001')
STUDENT_PASSWORD = os.getenv('EDUSHIFT_STUDENT_PASSWORD', 'EduShift123!')


class EduShiftUser(HttpUser):
    """Simulates public browsing and authenticated student shift matching traffic."""

    wait_time = between(1, 3)

    def on_start(self):
        self.token = None
        self.shift_ids = []
        self._authenticate()

    def _authenticate(self) -> bool:
        with self.client.post(
            '/api/auth/login',
            json={'identifier': STUDENT_IDENTIFIER, 'password': STUDENT_PASSWORD},
            name='/api/auth/login [init]',
            catch_response=True,
        ) as response:
            if response.status_code != 200:
                response.failure(f'Login failed with HTTP {response.status_code}')
                return False
            data = response.json()
            token = data.get('access_token')
            if not token:
                response.failure('Missing access_token in login response')
                return False
            self.token = token
            return True

    def _auth_headers(self) -> dict[str, str]:
        if not self.token:
            return {}
        return {'Authorization': f'Bearer {self.token}'}

    @task(3)
    def public_shifts_list(self):
        with self.client.get(
            '/api/public/shifts?limit=6&offset=0',
            name='/api/public/shifts',
            catch_response=True,
        ) as response:
            if response.status_code != 200:
                response.failure(f'Public shifts failed with HTTP {response.status_code}')
                return
            payload = response.json()
            if 'items' not in payload or 'total' not in payload:
                response.failure('Unexpected /api/public/shifts payload')

    @task(4)
    def student_shift_suggestions(self):
        if not self.token and not self._authenticate():
            return
        with self.client.get(
            '/api/student/dashboard',
            headers=self._auth_headers(),
            name='/api/student/dashboard',
            catch_response=True,
        ) as response:
            if response.status_code == 401:
                self.token = None
                response.failure('Unauthorized token on /api/student/dashboard')
                return
            if response.status_code != 200:
                response.failure(f'Student dashboard failed with HTTP {response.status_code}')
                return
            recommended = response.json().get('recommended_shifts', [])
            self.shift_ids = [item['id'] for item in recommended if item.get('id')]

    @task(2)
    def student_shift_match_detail(self):
        if not self.token and not self._authenticate():
            return
        if not self.shift_ids:
            return
        shift_id = self.shift_ids[0]
        with self.client.get(
            f'/api/shifts/{shift_id}',
            headers=self._auth_headers(),
            name='/api/shifts/{id}',
            catch_response=True,
        ) as response:
            if response.status_code != 200:
                response.failure(f'Shift detail failed with HTTP {response.status_code}')

    @task(1)
    def login_flow(self):
        with self.client.post(
            '/api/auth/login',
            json={'identifier': STUDENT_IDENTIFIER, 'password': STUDENT_PASSWORD},
            name='/api/auth/login',
            catch_response=True,
        ) as response:
            if response.status_code != 200:
                response.failure(f'Login failed with HTTP {response.status_code}')
                return
            token = response.json().get('access_token')
            if token:
                self.token = token
            else:
                response.failure('Missing access_token in login response')
