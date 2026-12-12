"""Shift search, own application state, withdraw, shift edit and change-password."""

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

PASSWORD = 'TestPass123!'


def _require_db():
    try:
        from app.database import engine

        with engine.connect() as connection:
            connection.exec_driver_sql('SELECT 1')
    except Exception as exc:
        pytest.skip(f'PostgreSQL integration database unavailable: {exc}')


def _naive(delta: timedelta) -> datetime:
    return (datetime.now(UTC) + delta).replace(tzinfo=None)


@pytest.fixture
def world(verified_register):
    """Two students, two verified employers and an admin, all removed afterwards."""
    _require_db()
    from app.core.security import create_token, pwd_context
    from app.database import SessionLocal
    from app.main import app
    from app.models import Employer, User

    client = TestClient(app)
    marker = 'ctr' + uuid.uuid4().hex[:10]
    usernames: list[str] = []

    def register(role, suffix):
        name = marker + suffix
        body = {'username': name, 'password': PASSWORD, 'role': role}
        body['full_name' if role == 'STUDENT' else 'company_name'] = name
        result = verified_register(client, body)
        assert result.status_code == 201, result.text
        usernames.append(name)
        data = result.json()
        return SimpleNamespace(
            id=data['user_id'], name=name, headers={'Authorization': 'Bearer ' + data['access_token']}
        )

    ns = SimpleNamespace(
        client=client,
        marker=marker,
        student=register('STUDENT', 'stu'),
        student2=register('STUDENT', 'stw'),
        employer=register('EMPLOYER', 'emp'),
        employer2=register('EMPLOYER', 'emq'),
    )
    with SessionLocal() as db:
        for emp in (ns.employer, ns.employer2):
            db.query(Employer).filter_by(user_id=uuid.UUID(emp.id)).one().is_verified = True
        admin = User(username=marker + 'adm', role='ADMIN', password_hash=pwd_context.hash(PASSWORD))
        db.add(admin)
        db.commit()
        usernames.append(admin.username)
        ns.admin = SimpleNamespace(
            id=str(admin.id), headers={'Authorization': 'Bearer ' + create_token(admin)}
        )

    def make_shift(employer=None, **kw):
        from app.models import JobShift

        values = {
            'title': marker + ' ca',
            'description': '',
            'location': 'Hà Nội',
            'start_time': _naive(timedelta(days=2)),
            'hourly_rate': 30000.0,
            'required_workers': 1,
            'required_skills': '',
            'status': 'OPEN',
        }
        values.update(kw)
        values.setdefault('end_time', values['start_time'] + timedelta(hours=3))
        with SessionLocal() as db:
            shift = JobShift(employer_id=uuid.UUID((employer or ns.employer).id), **values)
            db.add(shift)
            db.commit()
            return str(shift.id)

    def make_application(shift_id, student=None, status='PENDING', **kw):
        from app.models import Application

        with SessionLocal() as db:
            row = Application(
                student_id=uuid.UUID((student or ns.student).id),
                shift_id=uuid.UUID(shift_id),
                status=status,
                match_score=70,
                match_reasons='Phù hợp lịch',
                **kw,
            )
            db.add(row)
            db.commit()
            return str(row.id)

    def row(model, **filters):
        with SessionLocal() as db:
            item = db.query(model).filter_by(**filters).first()
            if item is not None:
                db.expunge(item)
            return item

    ns.make_shift = make_shift
    ns.make_application = make_application
    ns.row = row
    ns.SessionLocal = SessionLocal
    try:
        yield ns
    finally:
        with SessionLocal() as db:
            for name in usernames:
                user = db.query(User).filter(User.username == name).first()
                if user:
                    db.delete(user)
            db.commit()


# ---- GET /api/shifts ---------------------------------------------------------------------


def test_student_list_hides_started_and_closed_shifts(world):
    w = world
    future = w.make_shift(title=w.marker + ' tương lai')
    w.make_shift(title=w.marker + ' đã qua', start_time=_naive(timedelta(minutes=-5)))
    w.make_shift(title=w.marker + ' đóng', status='CLOSED')
    w.make_shift(title=w.marker + ' đầy', status='FULL')
    listed = w.client.get('/api/shifts', params={'q': w.marker}, headers=w.student.headers)
    assert listed.status_code == 200
    assert [item['id'] for item in listed.json()] == [future]
    assert listed.headers['X-Total-Count'] == '1'
    item = listed.json()[0]
    assert item['application_id'] is None and item['application_status'] is None
    assert item['start_time'].endswith('+00:00')
    # Employers still see their own shifts of every status.
    own = w.client.get('/api/shifts', headers=w.employer.headers).json()
    assert len([s for s in own if s['title'].startswith(w.marker)]) == 4


def test_student_list_reports_own_application_and_excludes_withdrawn_from_applicants(world):
    w = world
    shift = w.make_shift()
    w.make_application(shift, w.student, 'REJECTED')
    w.make_application(shift, w.student2, 'WITHDRAWN')
    listed = w.client.get('/api/shifts', params={'q': w.marker}, headers=w.student.headers).json()
    assert listed[0]['application_status'] == 'REJECTED' and listed[0]['application_id']
    assert listed[0]['applicants'] == 1
    other = w.client.get('/api/shifts', params={'q': w.marker}, headers=w.student2.headers).json()
    assert other[0]['application_status'] == 'WITHDRAWN'


def test_student_list_does_not_run_a_query_per_shift(world):
    from sqlalchemy import event

    from app.database import engine

    w = world
    for index in range(6):
        shift = w.make_shift(title=f'{w.marker} n{index}')
        w.make_application(shift, w.student)
    statements = []

    def count(conn, cursor, statement, *args):
        statements.append(statement)

    event.listen(engine, 'before_cursor_execute', count)
    try:
        response = w.client.get('/api/shifts', params={'q': w.marker}, headers=w.student.headers)
    finally:
        event.remove(engine, 'before_cursor_execute', count)
    assert len(response.json()) == 6
    selects = [s for s in statements if s.lstrip().upper().startswith('SELECT')]
    assert len(selects) <= 8, selects


def test_list_filters_sort_and_pagination(world):
    w = world
    a = w.make_shift(
        title=w.marker + ' Phục vụ',
        location='Quận 1',
        hourly_rate=25000,
        required_skills='Giao tiếp, Excel',
        start_time=_naive(timedelta(days=2)),
    )
    b = w.make_shift(
        title=w.marker + ' Kho',
        location=f'Cầu Giấy {w.marker}',
        hourly_rate=45000,
        required_skills='Excel',
        start_time=_naive(timedelta(days=3)),
    )
    c = w.make_shift(
        title=w.marker + ' Gia sư',
        location='Hà Đông',
        hourly_rate=None,
        required_skills='',
        start_time=_naive(timedelta(days=4)),
    )

    def ids(**params):
        params.setdefault('q', w.marker)
        response = w.client.get('/api/shifts', params=params, headers=w.student.headers)
        assert response.status_code == 200, response.text
        return [x['id'] for x in response.json()], response

    assert ids()[0] == [a, b, c]
    assert ids(q=w.marker.upper() + ' phục')[0] == [a]  # case-insensitive
    assert ids(q=f'cầu giấy {w.marker}')[0] == [b]  # location
    assert ids(q=w.marker[:6])[0] == [a, b, c]
    assert ids(min_rate=30000)[0] == [b]
    assert ids(skill='excel')[0] == [a, b]
    assert ids(skill='giao tiếp')[0] == [a]
    assert ids(skill='xcel')[0] == []  # whole skill only
    assert ids(sort='rate_desc')[0] == [b, a, c]
    page, response = ids(limit=2)
    assert page == [a, b] and response.headers['X-Total-Count'] == '3'
    page, response = ids(limit=2, offset=2)
    assert page == [c] and response.headers['X-Total-Count'] == '3'
    assert ids(limit=2, offset=5)[0] == []


def test_student_list_reports_fit_and_sorts_by_it(world):
    from app.database import SessionLocal
    from app.models import Schedule, Student

    w = world
    start = _naive(timedelta(days=2))
    with SessionLocal() as db:
        student = db.get(Student, uuid.UUID(w.student.id))
        student.skills = 'Excel'
        db.add(
            Schedule(
                student_id=student.user_id,
                type='STUDY',
                title='Học',
                start_time=start,
                end_time=start + timedelta(hours=3),
            )
        )
        db.commit()
    clash = w.make_shift(title=w.marker + ' clash', start_time=start)
    plain = w.make_shift(
        title=w.marker + ' plain', start_time=start + timedelta(days=1), required_skills='Kho'
    )
    skilled = w.make_shift(
        title=w.marker + ' skilled', start_time=start + timedelta(days=2), required_skills='Excel'
    )

    def listed(**params):
        response = w.client.get('/api/shifts', params={'q': w.marker, **params}, headers=w.student.headers)
        assert response.status_code == 200, response.text
        return response.json(), response.headers['X-Total-Count']

    by_time, _ = listed()
    assert [x['id'] for x in by_time] == [clash, plain, skilled]
    fit = {x['id']: x for x in by_time}
    assert fit[clash]['available'] is False and fit[clash]['match_score'] == 0
    assert fit[skilled]['match_score'] > fit[plain]['match_score'] > 0
    assert 'Đáp ứng 1/1 kỹ năng' in fit[skilled]['match_reasons']
    by_fit, total = listed(sort='match')
    assert [x['id'] for x in by_fit] == [skilled, plain, clash] and total == '3'
    page, total = listed(sort='match', limit=1, offset=1)
    assert [x['id'] for x in page] == [plain] and total == '3'


def test_list_company_search_and_like_wildcards_are_literal(world):
    w = world
    shift = w.make_shift(title=w.marker + ' 100%_ca')
    w.make_shift(title=w.marker + ' 100xxca')
    search = lambda q: [  # noqa: E731
        x['id'] for x in w.client.get('/api/shifts', params={'q': q}, headers=w.student.headers).json()
    ]
    assert search(w.marker + ' 100%_') == [shift]
    assert search('%' + w.marker + '%') == []
    assert search(w.marker + '\\') == []
    assert shift in search(w.employer.name)  # company name


def test_list_rejects_bad_parameters(world):
    w = world
    for params in (
        {'limit': 0},
        {'limit': 101},
        {'offset': -1},
        {'min_rate': -1},
        {'sort': 'cheapest'},
        {'date_from': '2030-13-01'},
        {'date_from': '2030-02-02', 'date_to': '2030-02-01'},
    ):
        response = w.client.get('/api/shifts', params=params, headers=w.student.headers)
        assert response.status_code == 422, params


def test_extreme_dates_return_an_empty_list_not_an_error(world):
    w = world
    for params in ({'date_from': '9999-12-31'}, {'date_to': '0001-01-01'}, {'date_to': '9999-12-31'}):
        response = w.client.get('/api/shifts', params=params, headers=w.student.headers)
        assert response.status_code == 200, params


def test_list_date_filter_uses_vietnam_calendar_days(world):
    w = world
    # 2030-01-01 23:59:59 in Ho Chi Minh City is 16:59:59 UTC; 00:00:00 on the 2nd is 17:00:00 UTC.
    last_second = w.make_shift(title=w.marker + ' a', start_time=datetime(2030, 1, 1, 16, 59, 59))
    first_second = w.make_shift(title=w.marker + ' b', start_time=datetime(2030, 1, 1, 17, 0, 0))
    before = w.make_shift(title=w.marker + ' c', start_time=datetime(2029, 12, 31, 16, 59, 59))

    def ids(**params):
        params['q'] = w.marker
        return [x['id'] for x in w.client.get('/api/shifts', params=params, headers=w.student.headers).json()]

    assert ids(date_from='2030-01-01', date_to='2030-01-01') == [last_second]
    assert ids(date_from='2030-01-02', date_to='2030-01-02') == [first_second]
    assert ids(date_from='2030-01-01') == [last_second, first_second]
    assert ids(date_to='2029-12-31') == [before]
    assert ids(date_from='2029-12-31', date_to='2030-01-02') == [before, last_second, first_second]


def test_employer_list_ignores_search_parameters_but_reports_total(world):
    w = world
    w.make_shift(title=w.marker + ' x', start_time=_naive(timedelta(minutes=-5)))
    w.make_shift(title=w.marker + ' y')
    response = w.client.get('/api/shifts', params={'q': 'nomatch', 'limit': 1}, headers=w.employer.headers)
    assert response.status_code == 200 and len(response.json()) == 2
    assert response.headers['X-Total-Count'] == '2'
    assert w.client.get('/api/shifts').status_code == 401


def test_student_dashboard_hides_started_shifts(world):
    w = world
    started = w.make_shift(title=w.marker + ' started', start_time=_naive(timedelta(minutes=-5)))
    upcoming = w.make_shift(title=w.marker + ' upcoming')
    shown = [
        s['id']
        for s in w.client.get('/api/student/dashboard', headers=w.student.headers).json()[
            'recommended_shifts'
        ]
    ]
    assert started not in shown
    assert upcoming in shown or len(shown) == 6  # dashboard shows at most 6


def test_student_dashboard_reports_this_week(world):
    w = world
    stats = w.client.get('/api/student/dashboard', headers=w.student.headers).json()['stats']
    assert stats['schedule_declared'] is False
    assert stats['week'] == {'study': 0, 'busy': 0, 'free': 0}
    start = _naive(timedelta(minutes=-30))  # spans now, so it is in this week whatever the day
    w.client.post(
        '/api/schedules',
        json={
            'title': 'Học',
            'type': 'STUDY',
            'start_time': start.isoformat() + 'Z',
            'end_time': (start + timedelta(hours=1)).isoformat() + 'Z',
        },
        headers=w.student.headers,
    )
    stats = w.client.get('/api/student/dashboard', headers=w.student.headers).json()['stats']
    assert stats['schedule_declared'] is True and stats['week']['study'] == 1


# ---- GET /api/shifts/{id} ----------------------------------------------------------------


@pytest.mark.parametrize(
    ('status', 'applied', 'invitation'),
    [
        ('PENDING', True, False),
        ('INVITED', False, True),
        ('ACCEPTED', True, False),
        ('LEAVE_REQUESTED', True, False),
        ('COMPLETED', True, False),
        ('REJECTED', True, False),
        ('DECLINED', True, False),
        ('CANCELLED', True, False),
        ('WITHDRAWN', False, False),
    ],
)
def test_shift_detail_reports_every_own_application_status(world, status, applied, invitation):
    w = world
    shift = w.make_shift()
    kw = {}
    if status in {'ACCEPTED', 'LEAVE_REQUESTED', 'COMPLETED'}:
        kw = {'checked_in_at': _naive(timedelta(hours=-1))}
    if status in {'CANCELLED', 'LEAVE_REQUESTED'}:
        kw.update(cancellation_reason='Bận việc gia đình', cancellation_requested_by='STUDENT')
    application = w.make_application(shift, status=status, **kw)
    data = w.client.get('/api/shifts/' + shift, headers=w.student.headers).json()
    assert data['application_id'] == application
    assert data['application_status'] == status
    assert data['applied'] is applied
    assert (data['invitation_id'] == application) is invitation
    assert 'match_score' in data and 'match_reasons' in data and 'available' in data
    assert data['reviewed'] is False
    assert data['cancellation_reason'] == kw.get('cancellation_reason')
    assert data['cancellation_requested_by'] == kw.get('cancellation_requested_by')
    if 'checked_in_at' in kw:
        assert data['checked_in_at'].endswith('+00:00')
    else:
        assert data['checked_in_at'] is None


def test_shift_detail_without_application_and_visibility(world):
    w = world
    shift = w.make_shift()
    data = w.client.get('/api/shifts/' + shift, headers=w.student.headers).json()
    assert data['application_id'] is None and data['application_status'] is None and data['applied'] is False
    closed = w.make_shift(status='CLOSED')
    assert w.client.get('/api/shifts/' + closed, headers=w.student.headers).status_code == 404
    w.make_application(closed, status='REJECTED')
    assert w.client.get('/api/shifts/' + closed, headers=w.student.headers).status_code == 200
    assert w.client.get('/api/shifts/' + shift, headers=w.employer2.headers).status_code == 404
    assert w.client.get('/api/shifts/' + shift, headers=w.employer.headers).json()['applicants'] == 0


def test_shift_detail_reports_review_flag(world):
    from app.models import Review

    w = world
    shift = w.make_shift()
    application = w.make_application(shift, status='COMPLETED', completed_at=_naive(timedelta(hours=-1)))
    with w.SessionLocal() as db:
        db.add(Review(application_id=uuid.UUID(application), reviewer_role='STUDENT', rating=5))
        db.commit()
    assert w.client.get('/api/shifts/' + shift, headers=w.student.headers).json()['reviewed'] is True


# ---- GET /api/student/applications -------------------------------------------------------


def test_student_applications_shape_and_order(world):
    from app.models import Review

    w = world
    old = w.make_shift(title=w.marker + ' old')
    new = w.make_shift(title=w.marker + ' new')
    first = w.make_application(old, status='COMPLETED', applied_at=_naive(timedelta(days=-3)))
    second = w.make_application(new, status='WITHDRAWN', applied_at=_naive(timedelta(days=-1)))
    with w.SessionLocal() as db:
        db.add(Review(application_id=uuid.UUID(first), reviewer_role='STUDENT', rating=4))
        db.commit()
    data = w.client.get('/api/student/applications', headers=w.student.headers).json()
    assert [x['id'] for x in data] == [second, first]
    keys = {
        'id', 'shift_id', 'title', 'company_id', 'company_name', 'location', 'hourly_rate', 'start_time',
        'end_time', 'shift_status', 'status', 'match_score', 'applied_at', 'checked_in_at',
        'checked_out_at', 'completed_at', 'cancellation_reason', 'cancellation_requested_by', 'reviewed',
    }  # fmt: skip
    assert set(data[0]) == keys
    assert data[0]['status'] == 'WITHDRAWN' and data[0]['reviewed'] is False and data[1]['reviewed'] is True
    assert data[0]['start_time'].endswith('+00:00') and data[0]['applied_at'].endswith('+00:00')
    assert data[0]['hourly_rate'] == 30000 and data[0]['shift_status'] == 'OPEN'
    assert w.client.get('/api/student/applications', headers=w.employer.headers).status_code == 403
    assert w.client.get('/api/student/applications', headers=w.student2.headers).json() == []


# ---- withdraw / re-apply -----------------------------------------------------------------


def test_withdraw_and_reapply_reuses_the_same_row(world):
    from app.models import Application, Notification

    w = world
    shift = w.make_shift()
    applied = w.client.post('/api/applications', headers=w.student.headers, json={'shift_id': shift})
    assert applied.status_code == 201
    application = applied.json()['application_id']
    url = f'/api/applications/{application}/withdraw'
    assert w.client.post(url, headers=w.employer.headers).status_code == 403
    assert w.client.post(url, headers=w.student2.headers).status_code == 404
    assert (
        w.client.post(f'/api/applications/{uuid.uuid4()}/withdraw', headers=w.student.headers).status_code
        == 404
    )
    done = w.client.post(url, headers=w.student.headers)
    assert done.status_code == 200 and done.json()['status'] == 'WITHDRAWN'
    assert w.client.post(url, headers=w.student.headers).status_code == 409
    with w.SessionLocal() as db:
        titles = [n.title for n in db.query(Notification).filter_by(user_id=uuid.UUID(w.employer.id))]
    assert 'Ứng viên đã rút đơn' in titles
    # Gone from the employer's views.
    assert w.client.get(f'/api/shifts/{shift}/applications', headers=w.employer.headers).json() == []
    assert w.client.get('/api/shifts/' + shift, headers=w.employer.headers).json()['applicants'] == 0
    assert (
        w.client.patch(f'/api/applications/{application}/accept', headers=w.employer.headers).status_code
        == 409
    )
    old_applied_at = w.row(Application, id=uuid.UUID(application)).applied_at
    again = w.client.post('/api/applications', headers=w.student.headers, json={'shift_id': shift})
    assert again.status_code == 201 and again.json()['application_id'] == application
    reused = w.row(Application, id=uuid.UUID(application))
    assert reused.status == 'PENDING' and reused.applied_at > old_applied_at
    assert (
        w.client.post('/api/applications', headers=w.student.headers, json={'shift_id': shift}).status_code
        == 409
    )
    listed = w.client.get(f'/api/shifts/{shift}/applications', headers=w.employer.headers).json()
    assert [x['id'] for x in listed] == [application]


@pytest.mark.parametrize('status', ['INVITED', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'DECLINED', 'COMPLETED'])
def test_withdraw_only_pending(world, status):
    w = world
    application = w.make_application(w.make_shift(), status=status)
    assert (
        w.client.post(f'/api/applications/{application}/withdraw', headers=w.student.headers).status_code
        == 409
    )


def test_withdrawn_does_not_count_for_the_employer_or_admin(world):
    w = world
    shift = w.make_shift()
    w.make_application(shift, w.student, 'WITHDRAWN')
    w.make_application(shift, w.student2, 'PENDING')
    dash = w.client.get('/api/dashboard', headers=w.employer.headers).json()
    assert dash['stats']['new_applications'] == 1
    assert sum(day['applications'] for day in dash['activity_7_days']) == 1
    assert (
        w.client.get('/api/student/dashboard', headers=w.student.headers).json()['stats'][
            'pending_applications'
        ]
        == 0
    )
    before = w.client.get('/api/admin/dashboard', headers=w.admin.headers).json()['stats']['applications']
    withdrawn_shift = w.make_shift()
    w.make_application(withdrawn_shift, w.student, 'WITHDRAWN')
    after = w.client.get('/api/admin/dashboard', headers=w.admin.headers).json()['stats']['applications']
    assert after == before
    profile = w.client.get(f'/api/students/{w.student.id}/profile', headers=w.employer.headers).json()
    assert profile['history'] == []
    assert profile['history'] == [] and w.client.get(
        f'/api/students/{w.student2.id}/profile', headers=w.employer.headers
    ).json()['history'][0]['start_time'].endswith('+00:00')


def test_invitation_reuses_a_withdrawn_row(world):
    from app.models import Application

    w = world
    shift = w.make_shift()
    withdrawn = w.make_application(shift, w.student, 'WITHDRAWN')
    url = f'/api/shifts/{shift}/invitations'
    invited = w.client.post(url, headers=w.employer.headers, json={'student_id': w.student.id})
    assert invited.status_code == 201 and invited.json()['id'] == withdrawn
    assert w.row(Application, id=uuid.UUID(withdrawn)).status == 'INVITED'
    # a live row still blocks a second invitation
    assert (
        w.client.post(url, headers=w.employer.headers, json={'student_id': w.student.id}).status_code == 409
    )
    assert (
        w.client.post(url, headers=w.employer2.headers, json={'student_id': w.student.id}).status_code == 404
    )


def test_shift_applications_list_has_attendance_fields(world):
    w = world
    shift = w.make_shift()
    w.make_application(
        shift,
        status='CANCELLED',
        cancellation_reason='Bận',
        cancellation_requested_by='STUDENT',
        checked_in_at=_naive(timedelta(hours=-3)),
    )
    item = w.client.get(f'/api/shifts/{shift}/applications', headers=w.employer.headers).json()[0]
    assert item['cancellation_reason'] == 'Bận' and item['cancellation_requested_by'] == 'STUDENT'
    assert item['checked_in_at'].endswith('+00:00')
    assert item['checked_out_at'] is None and item['completed_at'] is None
    assert w.client.get(f'/api/shifts/{shift}/applications', headers=w.employer2.headers).status_code == 404
    assert w.client.get(f'/api/shifts/{shift}/applications', headers=w.student.headers).status_code == 403


# ---- PATCH /api/shifts/{id} --------------------------------------------------------------


def _patch(w, shift, body, who=None):
    return w.client.patch('/api/shifts/' + shift, json=body, headers=(who or w.employer).headers)


def test_edit_shift_permissions_and_ownership(world):
    w = world
    shift = w.make_shift()
    assert _patch(w, shift, {'title': 'Mới'}, w.student).status_code == 403
    assert _patch(w, shift, {'title': 'Mới'}, w.admin).status_code == 403
    assert _patch(w, shift, {'title': 'Mới'}, w.employer2).status_code == 404
    assert _patch(w, str(uuid.uuid4()), {'title': 'Mới'}).status_code == 404
    assert w.client.patch('/api/shifts/' + shift, json={}).status_code == 401
    edited = _patch(
        w, shift, {'title': '  Tên mới  ', 'description': 'Mô tả', 'required_skills': ['A', ' B ', '']}
    )
    assert edited.status_code == 200
    data = edited.json()
    assert (
        data['title'] == 'Tên mới'
        and data['description'] == 'Mô tả'
        and data['required_skills'] == ['A', 'B']
    )
    assert data['start_time'].endswith('+00:00')
    assert _patch(w, shift, {}).status_code == 200  # no-op


def test_edit_shift_rejects_nulls_and_invalid_values(world):
    w = world
    shift = w.make_shift()
    for body in (
        {'title': None},
        {'location': None},
        {'start_time': None},
        {'end_time': None},
        {'hourly_rate': None},
        {'required_workers': None},
        {'required_skills': None},
        {'description': None},
        {'title': '  '},
        {'required_workers': 0},
        {'hourly_rate': -1},
        {'latitude': 100, 'longitude': 10},
    ):
        assert _patch(w, shift, body).status_code == 422, body


def test_edit_shift_validates_the_merged_result(world):
    w = world
    start = _naive(timedelta(days=2))
    shift = w.make_shift(start_time=start)
    earlier = (start - timedelta(hours=1)).replace(tzinfo=UTC).isoformat()
    later = (start + timedelta(hours=9)).replace(tzinfo=UTC).isoformat()
    assert _patch(w, shift, {'end_time': earlier}).status_code == 422  # end before the stored start
    assert _patch(w, shift, {'start_time': later}).status_code == 422  # start after the stored end
    past = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    assert _patch(w, shift, {'start_time': past, 'end_time': later}).status_code == 422
    assert _patch(w, shift, {'latitude': 10.5}).status_code == 422  # half a pair
    assert _patch(w, shift, {'latitude': 10.5, 'longitude': 106.5}).status_code == 200
    assert _patch(w, shift, {'longitude': None}).status_code == 422
    cleared = _patch(w, shift, {'latitude': None, 'longitude': None})
    assert cleared.status_code == 200 and cleared.json()['latitude'] is None
    moved = _patch(
        w,
        shift,
        {'start_time': later, 'end_time': (start + timedelta(hours=12)).replace(tzinfo=UTC).isoformat()},
    )
    assert moved.status_code == 200


def test_edit_started_shift_is_409(world):
    w = world
    shift = w.make_shift(start_time=_naive(timedelta(minutes=-10)))
    assert _patch(w, shift, {'title': 'Mới'}).status_code == 409


def test_edit_locks_time_location_and_pay_cut_once_someone_is_accepted(world):
    from app.models import Notification

    w = world
    start = _naive(timedelta(days=2))
    shift = w.make_shift(start_time=start, required_workers=3, hourly_rate=30000, location='Hà Nội')
    w.make_application(shift, w.student, 'ACCEPTED')
    pending = w.make_application(shift, w.student2, 'PENDING')
    assert pending
    start_iso = start.replace(tzinfo=UTC).isoformat()
    later = (start + timedelta(hours=1)).replace(tzinfo=UTC).isoformat()
    for body in (
        {'start_time': later},
        {'end_time': (start + timedelta(hours=5)).replace(tzinfo=UTC).isoformat()},
        {'location': 'TP HCM'},
        {'latitude': 1.0, 'longitude': 2.0},
        {'hourly_rate': 29999},
    ):
        response = _patch(w, shift, body)
        assert response.status_code == 409, body
        assert response.json()['detail']
    # values equal to the current ones are not changes
    same = _patch(w, shift, {'start_time': start_iso, 'location': 'Hà Nội', 'hourly_rate': 30000})
    assert same.status_code == 200
    with w.SessionLocal() as db:
        db.query(Notification).filter(Notification.shift_id == uuid.UUID(shift)).delete()
        db.commit()
    raised = _patch(w, shift, {'hourly_rate': 40000, 'description': 'x'})
    assert raised.status_code == 200 and raised.json()['hourly_rate'] == 40000
    with w.SessionLocal() as db:
        notified = {
            str(n.user_id) for n in db.query(Notification).filter(Notification.shift_id == uuid.UUID(shift))
        }
    assert notified == {w.student.id, w.student2.id}
    # description-only edits notify nobody
    with w.SessionLocal() as db:
        db.query(Notification).filter(Notification.shift_id == uuid.UUID(shift)).delete()
        db.commit()
        assert _patch(w, shift, {'description': 'chỉ mô tả'}).status_code == 200
        assert db.query(Notification).filter(Notification.shift_id == uuid.UUID(shift)).count() == 0


def test_leave_requested_also_locks_the_schedule_fields(world):
    w = world
    shift = w.make_shift()
    w.make_application(shift, w.student, 'LEAVE_REQUESTED')
    assert _patch(w, shift, {'location': 'Nơi khác'}).status_code == 409


def test_edit_free_changes_before_anyone_is_accepted_notify_applicants(world):
    from app.models import Notification

    w = world
    shift = w.make_shift()
    w.make_application(shift, w.student, 'PENDING')
    w.make_application(shift, w.student2, 'REJECTED')
    start = _naive(timedelta(days=5)).replace(tzinfo=UTC)
    response = _patch(
        w,
        shift,
        {
            'start_time': start.isoformat(),
            'end_time': (start + timedelta(hours=2)).isoformat(),
            'hourly_rate': 10000,
        },
    )
    assert response.status_code == 200, response.text
    with w.SessionLocal() as db:
        notified = {
            str(n.user_id)
            for n in db.query(Notification).filter(
                Notification.shift_id == uuid.UUID(shift), Notification.title == 'Ca làm đã được cập nhật'
            )
        }
    assert notified == {w.student.id}


def test_leave_can_only_be_requested_before_the_shift_starts(world):
    from app.models import JobShift

    w = world
    shift = w.make_shift()
    application = w.make_application(shift, w.student, 'ACCEPTED')
    url = f'/api/applications/{application}/leave-request'
    with w.SessionLocal() as db:
        row = db.get(JobShift, uuid.UUID(shift))
        original = row.start_time
        row.start_time = _naive(timedelta(minutes=-1))
        db.commit()
        late = w.client.post(url, json={'reason': 'Em bận thi'}, headers=w.student.headers)
        assert late.status_code == 409 and 'đã bắt đầu' in late.json()['detail']
        row.start_time = original
        db.commit()
    assert w.client.post(url, json={'reason': 'Em bận thi'}, headers=w.student.headers).status_code == 200


def test_a_pending_leave_request_keeps_its_seat_when_capacity_shrinks(world):
    w = world
    shift = w.make_shift(required_workers=3)
    w.make_application(shift, w.student, 'ACCEPTED')
    w.make_application(shift, w.student2, 'LEAVE_REQUESTED')
    assert _patch(w, shift, {'required_workers': 1}).status_code == 409
    assert _patch(w, shift, {'required_workers': 2}).json()['status'] == 'FULL'


def test_edit_required_workers_flips_status_and_checks_accepted_count(world):
    w = world
    shift = w.make_shift(required_workers=2)
    w.make_application(shift, w.student, 'ACCEPTED')
    w.make_application(shift, w.student2, 'ACCEPTED')
    assert _patch(w, shift, {'required_workers': 1}).status_code == 409
    assert _patch(w, shift, {'required_workers': 2}).json()['status'] == 'OPEN'  # unchanged value
    assert _patch(w, shift, {'required_workers': 3}).json()['status'] == 'OPEN'
    # FULL <-> OPEN
    full = w.make_shift(required_workers=1, status='FULL')
    w.make_application(full, w.student, 'ACCEPTED')
    assert _patch(w, full, {'required_workers': 2}).json()['status'] == 'OPEN'
    assert _patch(w, full, {'required_workers': 1}).json()['status'] == 'FULL'
    closed = w.make_shift(required_workers=1, status='CLOSED')
    assert _patch(w, closed, {'required_workers': 5}).json()['status'] == 'CLOSED'
    exact = w.make_shift(required_workers=3)
    w.make_application(exact, w.student, 'ACCEPTED')
    assert _patch(w, exact, {'required_workers': 1}).json()['status'] == 'FULL'


def test_edit_title_keeps_the_accepted_students_schedule_in_sync(world):
    from app.models import Schedule

    w = world
    shift = w.make_shift(title=w.marker + ' cũ')
    accepted = w.make_application(shift, w.student, 'ACCEPTED')
    with w.SessionLocal() as db:
        start = db.query(Schedule).count()  # noqa: F841
        db.add(
            Schedule(
                student_id=uuid.UUID(w.student.id),
                application_id=uuid.UUID(accepted),
                title=f'Ca làm: {w.marker} cũ',
                type='WORK',
                source='SHIFT',
                start_time=_naive(timedelta(days=2)),
                end_time=_naive(timedelta(days=2, hours=3)),
            )
        )
        db.commit()
    assert _patch(w, shift, {'title': w.marker + ' mới'}).status_code == 200
    assert w.row(Schedule, application_id=uuid.UUID(accepted)).title == f'Ca làm: {w.marker} mới'


def test_edit_does_not_consume_posting_quota(world):
    from app.models import EmployerSubscription

    w = world
    shift = w.make_shift()
    before = w.row(EmployerSubscription, employer_id=uuid.UUID(w.employer.id))
    assert _patch(w, shift, {'title': 'Tên khác'}).status_code == 200
    after = w.row(EmployerSubscription, employer_id=uuid.UUID(w.employer.id))
    assert (before.posts_used if before else None) == (after.posts_used if after else None)


# ---- POST /api/auth/change-password ------------------------------------------------------


def _login(w, who, client='web', password=PASSWORD):
    return w.client.post(
        '/api/auth/login', json={'identifier': who.name, 'password': password, 'client': client}
    )


@pytest.fixture
def clean_attempts():
    from app import models
    from app.database import SessionLocal

    def clear():
        with SessionLocal() as db:
            db.query(models.LoginAttempt).delete(synchronize_session=False)
            db.commit()

    clear()
    yield
    clear()


def test_change_password_success_revokes_old_sessions_and_keeps_current_device(world, clean_attempts):
    w = world
    old_mobile = _login(w, w.student, 'mobile').json()
    old_access = old_mobile['access_token']
    changed = w.client.post(
        '/api/auth/change-password',
        headers=w.student.headers,
        json={'current_password': PASSWORD, 'new_password': 'NewPass456!', 'client': 'mobile'},
    )
    assert changed.status_code == 200, changed.text
    body = changed.json()
    assert body['refresh_token'] and body['access_token'] and body['token_type'] == 'bearer'
    assert body['role'] == 'STUDENT' and body['expires_in'] > 0
    # old tokens are dead, the new ones work
    assert w.client.get('/api/auth/me', headers={'Authorization': 'Bearer ' + old_access}).status_code == 401
    assert (
        w.client.get('/api/auth/me', headers={'Authorization': 'Bearer ' + body['access_token']}).status_code
        == 200
    )
    stale = w.client.post('/api/auth/refresh', json={'refresh_token': old_mobile['refresh_token']})
    assert stale.status_code == 401
    fresh = w.client.post('/api/auth/refresh', json={'refresh_token': body['refresh_token']})
    assert fresh.status_code == 200
    assert _login(w, w.student).status_code == 401
    assert _login(w, w.student, password='NewPass456!').status_code == 200


def test_change_password_web_sets_the_refresh_cookie(world, clean_attempts):
    w = world
    changed = w.client.post(
        '/api/auth/change-password',
        headers=w.employer.headers,
        json={'current_password': PASSWORD, 'new_password': 'NewPass456!', 'client': 'web'},
    )
    assert changed.status_code == 200
    assert 'refresh_token' not in changed.json()
    assert 'set-cookie' in changed.headers


def test_change_password_rejections(world, clean_attempts):
    w = world
    url = '/api/auth/change-password'

    def post(body, headers=None):
        return w.client.post(url, headers=headers or w.student.headers, json=body)

    ok = {'current_password': PASSWORD, 'new_password': 'NewPass456!', 'client': 'web'}
    assert post({**ok, 'current_password': 'WrongPass999!'}).status_code == 403
    assert post({**ok, 'new_password': 'short1'}).status_code == 422
    assert post({**ok, 'new_password': 'onlyletters'}).status_code == 422
    assert post({**ok, 'new_password': '12345678'}).status_code == 422
    assert post({**ok, 'new_password': PASSWORD}).status_code == 422  # same as the old one
    assert post({**ok, 'client': 'tablet'}).status_code == 422
    assert post({'new_password': 'NewPass456!'}).status_code == 422
    assert w.client.post(url, json=ok).status_code == 401
    # nothing changed
    assert _login(w, w.student).status_code == 200


def test_change_password_wrong_current_is_rate_limited(world, clean_attempts):
    w = world
    body = {'current_password': 'WrongPass999!', 'new_password': 'NewPass456!', 'client': 'web'}
    for _ in range(5):
        assert (
            w.client.post('/api/auth/change-password', headers=w.student.headers, json=body).status_code
            == 403
        )
    locked = w.client.post(
        '/api/auth/change-password',
        headers=w.student.headers,
        json={**body, 'current_password': PASSWORD},
    )
    assert locked.status_code == 429
    # another account is unaffected
    other = w.client.post(
        '/api/auth/change-password',
        headers=w.student2.headers,
        json={'current_password': PASSWORD, 'new_password': 'NewPass456!'},
    )
    assert other.status_code == 200
