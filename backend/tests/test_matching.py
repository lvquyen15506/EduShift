from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.matching import match_student_shift, schedule_available, schedule_declared, utc_naive

START = datetime(2026, 10, 12, 8)
END = datetime(2026, 10, 12, 12)


def entry(start, end, kind):
    return SimpleNamespace(start_time=start, end_time=end, type=kind)


CLASS = entry(START - timedelta(days=1), END - timedelta(days=1), 'STUDY')


def student(schedules=(CLASS,), skills='Giao tiếp', rating=4):
    return SimpleNamespace(schedules=schedules, skills=skills, average_rating=rating)


def shift(skills='Giao tiếp,Excel'):
    return SimpleNamespace(start_time=START, end_time=END, required_skills=skills)


def test_busy_overlap_blocks_but_touching_boundary_does_not():
    assert not schedule_available(
        START, END, [entry(START - timedelta(hours=1), START + timedelta(minutes=1), 'STUDY')]
    )
    assert schedule_available(START, END, [entry(END, END + timedelta(hours=1), 'BUSY')])


def test_no_declared_schedule_and_free_rows_are_available_by_default():
    assert schedule_available(START, END, [])
    assert schedule_available(START, END, [entry(START, END - timedelta(minutes=1), 'FREE')])
    assert not schedule_available(
        START,
        END,
        [entry(START, END, 'FREE'), entry(START + timedelta(hours=1), START + timedelta(hours=2), 'STUDY')],
    )


def test_score_uses_actual_skills_rating_and_availability():
    result = match_student_shift(student(), shift())
    assert result['score'] == 85
    assert result['available'] is True
    assert match_student_shift(student(skills='Giao tiếp,Excel', rating=5), shift())['score'] == 100
    assert match_student_shift(student(schedules=[entry(START, END, 'STUDY')]), shift())['score'] == 0


def test_a_student_without_a_timetable_is_not_called_a_time_fit():
    unknown = match_student_shift(student(schedules=[]), shift())
    assert unknown['available'] is True
    assert unknown['score'] == 55  # 30 below the same student with a timetable
    assert 'Phù hợp thời gian' not in unknown['reasons']
    assert 'Chưa khai báo lịch quanh ngày này' in unknown['reasons']


def test_only_rows_the_student_entered_near_the_shift_count_as_a_timetable():
    last_term = entry(START - timedelta(days=90), END - timedelta(days=90), 'STUDY')
    accepted_shift = entry(START - timedelta(days=1), END - timedelta(days=1), 'WORK')
    assert not schedule_declared(START, [last_term, accepted_shift])
    assert schedule_declared(START, [CLASS])
    assert schedule_declared(START, [entry(END, END + timedelta(hours=2), 'FREE')])


def test_aware_datetimes_are_normalized_to_utc():
    local = datetime(2026, 10, 12, 15, tzinfo=timezone(timedelta(hours=7)))
    assert utc_naive(local) == START


def test_unreviewed_students_have_no_invented_rating_and_distance_is_banded():
    unreviewed = student(rating=None)
    assert match_student_shift(unreviewed, shift())['score'] == 73
    unreviewed.latitude, unreviewed.longitude = 21.0285, 105.8542
    nearby = shift()
    nearby.latitude, nearby.longitude = 21.029, 105.855
    far = shift()
    far.latitude, far.longitude = 22.0, 106.0
    close_match = match_student_shift(unreviewed, nearby)
    far_match = match_student_shift(unreviewed, far)
    assert close_match['score'] > far_match['score']
    assert 'dưới 5 km' in close_match['reasons'][-1]
    assert all('Đánh giá thật' not in reason for reason in close_match['reasons'])
