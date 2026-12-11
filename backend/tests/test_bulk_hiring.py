"""Posting many shifts at once, bulk accept/reject/invite and the double booking guard."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from test_contract_shifts_applications import world  # noqa: F401  (shared fixture)

NO_SUCH_ID = '00000000-0000-0000-0000-00000000dead'


def _at(days: int, hour: int = 11, hours: float = 4) -> dict:
    """A slot `days` from now; 11:00 UTC is 18:00 in Vietnam."""
    start = (datetime.now(UTC) + timedelta(days=days)).replace(hour=hour, minute=0, second=0, microsecond=0)
    return {'start_time': start.isoformat(), 'end_time': (start + timedelta(hours=hours)).isoformat()}


def _naive(days: float) -> datetime:
    return (datetime.now(UTC) + timedelta(days=days)).replace(tzinfo=None)


def _body(w, slots, **kw) -> dict:
    return {'title': w.marker + ' phục vụ', 'location': 'Hà Nội', 'hourly_rate': 30000, 'slots': slots, **kw}


def _post(w, slots, employer=None, **kw):
    headers = (employer or w.employer).headers
    return w.client.post('/api/shifts/bulk', json=_body(w, slots, **kw), headers=headers)


def _plan(w) -> dict:
    return w.client.get('/api/employer/plan', headers=w.employer.headers).json()


def _decide(w, shift_id, action, ids, employer=None):
    return w.client.post(
        f'/api/shifts/{shift_id}/applications/decide',
        json={'action': action, 'application_ids': ids},
        headers=(employer or w.employer).headers,
    )


def _notifications(w, user, text='') -> list:
    from app.models import Notification

    with w.SessionLocal() as db:
        rows = db.query(Notification).filter_by(user_id=uuid.UUID(user.id)).all()
        return [(n.kind, n.title, n.body, n.shift_id) for n in rows if text in n.title + n.body]


def _status(w, application_id) -> str:
    from app.models import Application

    return w.row(Application, id=uuid.UUID(application_id)).status


def _shift_status(w, shift_id) -> str:
    from app.models import JobShift

    return w.row(JobShift, id=uuid.UUID(shift_id)).status


# ---- POST /api/shifts/bulk ---------------------------------------------------------------


def test_bulk_post_creates_one_shift_per_day_and_uses_one_post_each(world):  # noqa: F811
    w = world
    result = _post(w, [_at(4), _at(2), _at(3)], required_workers=3, required_skills=['Pha chế'])
    assert result.status_code == 201, result.text
    shifts = result.json()['shifts']
    starts = [s['start_time'] for s in shifts]
    assert len(shifts) == 3 and starts == sorted(starts)
    assert all(s['required_workers'] == 3 and s['required_skills'] == ['Pha chế'] for s in shifts)
    plan = _plan(w)
    assert plan['posts_used'] == 3 and plan['posts_remaining'] == 2


def test_bulk_post_is_all_or_nothing(world):  # noqa: F811
    from app.models import JobShift

    w = world
    too_many = _post(w, [_at(day) for day in range(2, 8)])
    assert too_many.status_code == 402 and 'Cần 6 lượt' in too_many.json()['detail']
    past = _post(w, [_at(2), _at(-1)])
    assert (
        past.status_code == 422 and 'tương lai' in past.json()['detail'] and '(ngày ' in past.json()['detail']
    )
    assert _post(w, [_at(2), _at(2)]).status_code == 422, 'the same day twice'
    assert _post(w, [_at(2), _at(3, hours=-1)]).status_code == 422
    assert _post(w, []).status_code == 422
    assert _post(w, [_at(day) for day in range(1, 33)]).status_code == 422
    assert w.row(JobShift, employer_id=uuid.UUID(w.employer.id)) is None
    assert _plan(w)['posts_used'] == 0


def test_bulk_post_accepts_consecutive_overnight_shifts(world):  # noqa: F811
    # 15:00 UTC is 22:00 in Vietnam, so each one ends at 06:00 the next day.
    result = _post(world, [_at(2, hour=15, hours=8), _at(3, hour=15, hours=8)])
    assert result.status_code == 201, result.text


def test_bulk_post_permissions(world):  # noqa: F811
    from app.models import Employer

    w = world
    assert _post(w, [_at(2)], employer=w.student).status_code == 403
    with w.SessionLocal() as db:
        db.query(Employer).filter_by(user_id=uuid.UUID(w.employer2.id)).one().is_verified = False
        db.commit()
    assert _post(w, [_at(2)], employer=w.employer2).status_code == 403


def test_bulk_post_sends_each_student_one_notification(world):  # noqa: F811
    w = world
    followed = w.client.put(f'/api/employers/{w.employer.id}/follow', headers=w.student.headers)
    assert followed.status_code in {200, 201, 204}
    # student2 studies on the first day, so only two of the three shifts suit them.
    busy = {**_at(2), 'title': 'Học', 'type': 'STUDY'}
    assert w.client.post('/api/schedules', json=busy, headers=w.student2.headers).status_code == 201
    assert _post(w, [_at(2), _at(3), _at(4)]).status_code == 201
    follower = _notifications(w, w.student, w.marker + ' phục vụ')
    assert [(kind, shift_id) for kind, _, _, shift_id in follower] == [('FOLLOWED_EMPLOYER', None)]
    assert 'vừa đăng 3 ca mới' in follower[0][1]
    other = _notifications(w, w.student2, w.marker + ' phục vụ')
    if other:  # a student without reviews or skills may score below the MATCH threshold
        assert len(other) == 1 and 'Có 2 ca làm phù hợp' in other[0][1] and other[0][3] is None


def test_concurrent_bulk_posts_cannot_exceed_the_quota(world):  # noqa: F811
    w = world
    with ThreadPoolExecutor(2) as pool:
        first = pool.submit(_post, w, [_at(day) for day in (2, 3, 4)])
        second = pool.submit(_post, w, [_at(day) for day in (5, 6, 7)])
        codes = sorted([first.result().status_code, second.result().status_code])
    assert codes == [201, 402]
    assert _plan(w)['posts_used'] == 3


# ---- Double booking ----------------------------------------------------------------------


def test_a_student_cannot_be_accepted_into_overlapping_shifts(world):  # noqa: F811
    w = world
    start = _naive(2)
    first = w.make_shift(start_time=start)
    overlapping = w.make_shift(w.employer2, start_time=start + timedelta(hours=2))
    back_to_back = w.make_shift(w.employer2, start_time=start + timedelta(hours=3))
    a, b, c = (w.make_application(shift) for shift in (first, overlapping, back_to_back))

    def accept(application_id, employer):
        return w.client.patch(f'/api/applications/{application_id}/accept', headers=employer.headers)

    assert accept(a, w.employer).status_code == 200
    refused = accept(b, w.employer2)
    assert refused.status_code == 409 and 'trùng giờ' in refused.json()['detail']
    assert w.marker not in refused.json()['detail'], "the other employer's shift must not leak"
    assert _status(w, b) == 'PENDING' and _shift_status(w, overlapping) == 'OPEN'
    listed = w.client.get('/api/shifts', params={'q': w.marker}, headers=w.student.headers).json()
    assert {s['id']: s['shift_conflict'] for s in listed} == {overlapping: True, back_to_back: False}
    for shift, conflict in ((first, False), (overlapping, True), (back_to_back, False)):
        seen = w.client.get(f'/api/shifts/{shift}', headers=w.student.headers).json()
        assert seen['shift_conflict'] is conflict
    assert accept(c, w.employer2).status_code == 200


def test_a_student_cannot_take_an_invitation_that_overlaps_a_taken_shift(world):  # noqa: F811
    w = world
    start = _naive(2)
    taken, offered = w.make_shift(start_time=start), w.make_shift(w.employer2, start_time=start)
    mine = w.make_application(taken)
    assert w.client.patch(f'/api/applications/{mine}/accept', headers=w.employer.headers).status_code == 200
    invitation = w.make_application(offered, status='INVITED')
    url = f'/api/applications/{invitation}/respond'
    refused = w.client.patch(url, json={'accept': True}, headers=w.student.headers)
    assert refused.status_code == 409 and 'trùng giờ' in refused.json()['detail']
    assert w.client.patch(url, json={'accept': False}, headers=w.student.headers).status_code == 200


def test_study_hours_do_not_block_acceptance(world):  # noqa: F811
    w = world
    slot = _at(2)
    study = {**slot, 'title': 'Học', 'type': 'STUDY'}
    assert w.client.post('/api/schedules', json=study, headers=w.student.headers).status_code == 201
    start = datetime.fromisoformat(slot['start_time']).replace(tzinfo=None)
    application = w.make_application(w.make_shift(start_time=start))
    result = w.client.patch(f'/api/applications/{application}/accept', headers=w.employer.headers)
    assert result.status_code == 200, result.text


def test_two_employers_accepting_the_same_student_at_once(world):  # noqa: F811
    w = world
    for attempt in range(4):
        start = _naive(2 + attempt)
        jobs = [(e, w.make_application(w.make_shift(e, start_time=start))) for e in (w.employer, w.employer2)]
        with ThreadPoolExecutor(2) as pool:
            codes = list(
                pool.map(
                    lambda job: (
                        w.client.patch(
                            f'/api/applications/{job[1]}/accept', headers=job[0].headers
                        ).status_code
                    ),
                    jobs,
                )
            )
        assert sorted(codes) == [200, 409], codes


def test_a_pending_leave_request_keeps_its_seat(world):  # noqa: F811
    w = world
    shift = w.make_shift(status='CLOSED')
    w.make_application(shift, status='LEAVE_REQUESTED')
    reopened = w.client.patch(
        f'/api/shifts/{shift}/status', json={'status': 'OPEN'}, headers=w.employer.headers
    )
    assert reopened.status_code == 200 and reopened.json()['status'] == 'FULL'


def _set_status(w, shift, status):
    return w.client.patch(f'/api/shifts/{shift}/status', json={'status': status}, headers=w.employer.headers)


def test_closing_ends_unanswered_invitations_and_they_can_be_sent_again(world):  # noqa: F811
    w = world
    shift = w.make_shift(required_workers=2)
    invited = w.make_application(shift, w.student, 'INVITED')
    pending = w.make_application(shift, w.student2, 'PENDING')
    assert _set_status(w, shift, 'CLOSED').status_code == 200
    assert _status(w, invited) == 'CANCELLED' and _status(w, pending) == 'PENDING'
    assert len(_notifications(w, w.student, 'Lời mời không còn hiệu lực')) == 1
    seen = w.client.get(f'/api/shifts/{shift}', headers=w.student.headers).json()
    assert seen['invitation_id'] is None and 'đóng tuyển' in seen['cancellation_reason']
    answer = w.client.patch(
        f'/api/applications/{invited}/respond', json={'accept': True}, headers=w.student.headers
    )
    assert answer.status_code == 409

    assert _set_status(w, shift, 'OPEN').json()['status'] == 'OPEN'
    again = w.client.post(
        f'/api/shifts/{shift}/invitations', json={'student_id': w.student.id}, headers=w.employer.headers
    )
    assert again.status_code == 201, again.text
    seen = w.client.get(f'/api/shifts/{shift}', headers=w.student.headers).json()
    assert seen['application_status'] == 'INVITED' and seen['cancellation_reason'] is None


def test_a_student_who_left_by_themselves_cannot_be_invited_again(world):  # noqa: F811
    w = world
    shift = w.make_shift()
    w.make_application(shift, status='CANCELLED', cancellation_requested_by='STUDENT')
    again = w.client.post(
        f'/api/shifts/{shift}/invitations', json={'student_id': w.student.id}, headers=w.employer.headers
    )
    assert again.status_code == 409


def test_closing_a_full_shift_keeps_the_student_and_the_counts(world):  # noqa: F811
    w = world
    shift = w.make_shift(status='FULL')
    held = w.make_application(shift, status='LEAVE_REQUESTED')
    w.make_shift(status='CLOSED')  # nobody holds it: it will not take place
    assert _set_status(w, shift, 'CLOSED').json()['status'] == 'CLOSED'
    assert _status(w, held) == 'LEAVE_REQUESTED'
    employer = w.client.get('/api/dashboard', headers=w.employer.headers).json()
    assert employer['stats']['upcoming_shifts'] == 1
    assert [item['id'] for item in employer['upcoming_schedule']] == [shift]
    student = w.client.get('/api/student/dashboard', headers=w.student.headers).json()
    assert student['stats']['accepted_applications'] == 1


# ---- POST /api/shifts/{id}/applications/decide -------------------------------------------


def test_bulk_accept_reports_each_application(world):  # noqa: F811
    w = world
    start = _naive(2)
    busy = w.make_application(w.make_shift(w.employer2, start_time=start))
    assert w.client.patch(f'/api/applications/{busy}/accept', headers=w.employer2.headers).status_code == 200
    shift = w.make_shift(start_time=start, required_workers=2)
    clash, fine = w.make_application(shift), w.make_application(shift, w.student2)
    result = _decide(w, shift, 'ACCEPT', [clash, fine, fine, NO_SUCH_ID])
    assert result.status_code == 200, result.text
    body = result.json()
    assert body['succeeded'] == 1 and [item['id'] for item in body['results']] == [clash, fine, NO_SUCH_ID]
    assert 'trùng giờ' in body['results'][0]['error'] and body['results'][0]['ok'] is False
    assert body['results'][1] == {'id': fine, 'ok': True, 'status': 'ACCEPTED', 'error': None}
    assert _status(w, clash) == 'PENDING' and _status(w, fine) == 'ACCEPTED'
    assert _shift_status(w, shift) == 'OPEN'


def test_bulk_accept_stops_at_capacity_in_the_order_sent(world):  # noqa: F811
    w = world
    shift = w.make_shift(required_workers=1)
    first, second = w.make_application(shift, w.student2), w.make_application(shift)
    body = _decide(w, shift, 'ACCEPT', [first, second]).json()
    assert [item['ok'] for item in body['results']] == [True, False]
    assert 'đủ người' in body['results'][1]['error']
    assert _status(w, second) == 'PENDING' and _shift_status(w, shift) == 'FULL'


def test_bulk_reject_and_scope(world):  # noqa: F811
    w = world
    shift, other = w.make_shift(), w.make_shift()
    a, b = w.make_application(shift), w.make_application(shift, w.student2, status='ACCEPTED')
    elsewhere = w.make_application(other)
    assert _decide(w, shift, 'REJECT', [a], employer=w.employer2).status_code == 404
    assert _decide(w, shift, 'REJECT', [a], employer=w.student).status_code == 403
    assert _decide(w, shift, 'DELETE', [a]).status_code == 422
    assert _decide(w, shift, 'REJECT', []).status_code == 422
    body = _decide(w, shift, 'REJECT', [a, b, elsewhere]).json()
    assert [item['ok'] for item in body['results']] == [True, False, False]
    assert (_status(w, a), _status(w, b), _status(w, elsewhere)) == ('REJECTED', 'ACCEPTED', 'PENDING')
    assert len(_notifications(w, w.student, 'chưa được chấp nhận')) == 1


# ---- Invitations -------------------------------------------------------------------------


def test_bulk_invite_reports_each_student(world):  # noqa: F811
    w = world
    shift = w.make_shift()
    w.make_application(shift)
    url = f'/api/shifts/{shift}/invitations/bulk'
    body = {'student_ids': [w.student.id, w.student2.id, NO_SUCH_ID]}
    assert w.client.post(url, json=body, headers=w.employer2.headers).status_code == 404
    result = w.client.post(url, json=body, headers=w.employer.headers)
    assert result.status_code == 200, result.text
    data = result.json()
    assert data['succeeded'] == 1
    assert [item['status'] for item in data['results']] == [None, 'INVITED', None]
    assert len(_notifications(w, w.student2, 'Lời mời nhận ca làm')) == 1
    too_many = {'student_ids': [str(uuid.uuid4()) for _ in range(21)]}
    assert w.client.post(url, json=too_many, headers=w.employer.headers).status_code == 422


def test_waiting_invitations_are_limited(world, monkeypatch):  # noqa: F811
    from app.services import hiring

    w = world
    monkeypatch.setattr(hiring, 'MIN_PENDING_INVITATIONS', 1)
    monkeypatch.setattr(hiring, 'PENDING_INVITATIONS_PER_WORKER', 1)
    shift = w.make_shift()
    url = f'/api/shifts/{shift}/invitations'
    both = {'student_ids': [w.student.id, w.student2.id]}
    data = w.client.post(url + '/bulk', json=both, headers=w.employer.headers).json()
    assert [item['ok'] for item in data['results']] == [True, False]
    assert 'đang chờ' in data['results'][1]['error']
    single = w.client.post(url, json={'student_id': w.student2.id}, headers=w.employer.headers)
    assert single.status_code == 409


def test_inviting_while_the_student_applies_never_fails_with_500(world):  # noqa: F811
    w = world
    for _ in range(5):
        shift = w.make_shift()
        with ThreadPoolExecutor(2) as pool:
            invited = pool.submit(
                w.client.post,
                f'/api/shifts/{shift}/invitations/bulk',
                json={'student_ids': [w.student.id]},
                headers=w.employer.headers,
            )
            applied = pool.submit(
                w.client.post, '/api/applications', json={'shift_id': shift}, headers=w.student.headers
            )
            assert invited.result().status_code == 200
            won = invited.result().json()['succeeded'] + (applied.result().status_code == 201)
        assert applied.result().status_code in {201, 409} and won == 1


@pytest.mark.parametrize('field', ['title', 'location'])
def test_overlong_text_is_a_validation_error(world, field):  # noqa: F811
    assert _post(world, [_at(2)], **{field: 'x' * 301}).status_code == 422
