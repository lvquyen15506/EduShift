"""Bulk mock data for local demos: 500 students (mostly ICTU), 100 Thái Nguyên businesses, Aug 2026 to Jan 2027.

Creates students with a full semester timetable and January exams, businesses with shifts, applications,
completed work and reviews, and the plans, payments and balances those businesses would have.
Every account it creates has a username starting with `mock_`, so `--clean` removes all of it.

Refuses to run when APP_ENV=production unless --production is given, and always when the database
is not on the same machine (the `db` service or localhost).

    python -m app.scripts.mock_bulk            # create (removes an earlier mock set first)
    python -m app.scripts.mock_bulk --clean    # remove the mock set only
    python -m app.scripts.mock_bulk --production   # allow APP_ENV=production (demo servers only)
"""

import os
import random
import sys
import uuid
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from urllib.parse import urlparse

from sqlalchemy import insert, text

from app import models
from app.core.security import pwd_context
from app.database import SessionLocal

SEED = 20260801
PREFIX = 'mock_'
PASSWORD = 'EduShift123!'
VN = timedelta(hours=7)
DATA_START = date(2026, 8, 1)
DATA_END = date(2027, 1, 31)
SEMESTER_START = date(2026, 8, 24)
CLASSES_END = date(2027, 1, 10)
EXAMS = (date(2027, 1, 11), date(2027, 1, 29))
N_STUDENTS = 500
N_EMPLOYERS = 100

# ---------------------------------------------------------------- places
UNIVERSITIES = [
    # name, share, lat, lng
    ('Trường ĐH Công nghệ Thông tin và Truyền thông (ICTU)', 70, 21.5838, 105.8077),
    ('Trường ĐH Kỹ thuật Công nghiệp - ĐH Thái Nguyên', 8, 21.5689, 105.8252),
    ('Trường ĐH Kinh tế và Quản trị Kinh doanh - ĐH Thái Nguyên', 8, 21.5822, 105.8066),
    ('Trường ĐH Sư phạm - ĐH Thái Nguyên', 7, 21.5996, 105.8294),
    ('Trường ĐH Nông Lâm - ĐH Thái Nguyên', 4, 21.5867, 105.8095),
    ('Trường ĐH Y Dược - ĐH Thái Nguyên', 3, 21.5958, 105.8306),
]
ICTU_MAJORS = {
    'Công nghệ thông tin': [
        'Lập trình hướng đối tượng',
        'Cơ sở dữ liệu',
        'Mạng máy tính',
        'Phân tích thiết kế hệ thống',
    ],
    'Kỹ thuật phần mềm': ['Kiểm thử phần mềm', 'Lập trình Web', 'Công nghệ Java', 'Quản lý dự án phần mềm'],
    'Khoa học máy tính': ['Cấu trúc dữ liệu và giải thuật', 'Trí tuệ nhân tạo', 'Học máy', 'Toán rời rạc'],
    'An toàn thông tin': ['Mật mã học', 'An ninh mạng', 'Kiểm thử xâm nhập', 'Hệ điều hành'],
    'Hệ thống thông tin': ['Hệ quản trị CSDL', 'Phân tích dữ liệu', 'Kho dữ liệu', 'Thương mại điện tử'],
    'Mạng máy tính và truyền thông dữ liệu': [
        'Quản trị mạng',
        'Điện toán đám mây',
        'Truyền số liệu',
        'Linux',
    ],
    'Công nghệ kỹ thuật điện tử - viễn thông': [
        'Điện tử số',
        'Vi xử lý',
        'Thông tin di động',
        'Xử lý tín hiệu số',
    ],
    'Công nghệ kỹ thuật điều khiển và tự động hóa': [
        'Lý thuyết điều khiển',
        'PLC',
        'Cảm biến',
        'Robot công nghiệp',
    ],
    'Kỹ thuật y sinh': ['Thiết bị y tế', 'Xử lý ảnh y sinh', 'Điện tử y sinh', 'Giải phẫu sinh lý'],
    'Truyền thông đa phương tiện': ['Dựng phim', 'Thiết kế đồ họa 2D', 'Nhiếp ảnh', 'Kỹ xảo truyền hình'],
    'Thiết kế đồ họa': ['Typography', 'Thiết kế nhận diện thương hiệu', 'Minh họa số', 'UI/UX cơ bản'],
    'Công nghệ truyền thông': [
        'Báo chí đa phương tiện',
        'Sản xuất nội dung số',
        'Quan hệ công chúng',
        'Livestream',
    ],
    'Thương mại điện tử': [
        'Marketing số',
        'Quản trị bán hàng online',
        'Logistics TMĐT',
        'Thanh toán điện tử',
    ],
    'Kinh tế số': ['Kinh tế vi mô', 'Phân tích kinh doanh', 'Tài chính số', 'Khởi nghiệp'],
    'Quản trị văn phòng': ['Soạn thảo văn bản', 'Lưu trữ học', 'Kỹ năng giao tiếp', 'Tin học văn phòng'],
}
ICTU_SHARE = [14, 10, 8, 7, 7, 6, 6, 5, 3, 8, 7, 5, 6, 4, 4]
OTHER_MAJORS = {
    'Trường ĐH Kỹ thuật Công nghiệp - ĐH Thái Nguyên': {
        'Kỹ thuật cơ khí': ['Vẽ kỹ thuật', 'Sức bền vật liệu', 'CAD/CAM', 'Nguyên lý máy'],
        'Kỹ thuật điện': ['Mạch điện', 'Máy điện', 'Cung cấp điện', 'Điện tử công suất'],
    },
    'Trường ĐH Kinh tế và Quản trị Kinh doanh - ĐH Thái Nguyên': {
        'Kế toán': ['Nguyên lý kế toán', 'Kế toán tài chính', 'Thuế', 'Kiểm toán'],
        'Marketing': [
            'Marketing căn bản',
            'Hành vi người tiêu dùng',
            'Nghiên cứu thị trường',
            'Digital marketing',
        ],
        'Quản trị kinh doanh': ['Quản trị học', 'Quản trị nhân lực', 'Quản trị tài chính', 'Kinh tế vĩ mô'],
    },
    'Trường ĐH Sư phạm - ĐH Thái Nguyên': {
        'Sư phạm Tiếng Anh': ['Ngữ âm', 'Phương pháp giảng dạy', 'Đọc hiểu', 'Văn hóa Anh Mỹ'],
        'Sư phạm Toán': ['Giải tích', 'Đại số tuyến tính', 'Xác suất thống kê', 'Lý luận dạy học'],
    },
    'Trường ĐH Nông Lâm - ĐH Thái Nguyên': {
        'Công nghệ thực phẩm': ['Hóa sinh', 'Vi sinh thực phẩm', 'Kiểm nghiệm', 'An toàn thực phẩm'],
    },
    'Trường ĐH Y Dược - ĐH Thái Nguyên': {
        'Điều dưỡng': ['Giải phẫu', 'Điều dưỡng cơ bản', 'Dược lý', 'Chăm sóc người bệnh'],
    },
}
GENERAL_COURSES = [
    'Triết học Mác - Lênin',
    'Tiếng Anh 3',
    'Giáo dục thể chất',
    'Pháp luật đại cương',
    'Kỹ năng mềm',
]
MAJOR_SKILLS = {
    'Thiết kế đồ họa': ['Canva', 'Photoshop', 'Thiết kế'],
    'Truyền thông đa phương tiện': ['Chụp ảnh', 'Quay dựng video', 'Canva'],
    'Công nghệ truyền thông': ['Quản lý fanpage', 'Viết nội dung', 'Livestream'],
    'Thương mại điện tử': ['Bán hàng online', 'Quản lý fanpage', 'Excel'],
    'Kinh tế số': ['Excel', 'Bán hàng'],
    'Quản trị văn phòng': ['Tin học văn phòng', 'Excel', 'Lễ tân'],
    'Sư phạm Tiếng Anh': ['Tiếng Anh', 'Trợ giảng', 'Gia sư'],
    'Sư phạm Toán': ['Gia sư', 'Trợ giảng'],
    'Kế toán': ['Excel', 'Thu ngân'],
    'Marketing': ['Bán hàng', 'Quản lý fanpage', 'Tư vấn'],
}
TECH_SKILLS = ['Tin học văn phòng', 'Cài đặt máy tính', 'Sửa chữa máy tính', 'Lập trình']
COMMON_SKILLS = [
    'Giao tiếp',
    'Phục vụ',
    'Pha chế',
    'Thu ngân',
    'Bán hàng',
    'Tư vấn',
    'Tiếng Anh',
    'Đóng gói',
    'Kiểm kho',
    'Lễ tân',
]
STREETS = [
    ('Đường Z115, Quyết Thắng', 21.5850, 105.8040),
    ('Đường Quang Trung, Thịnh Đán', 21.5790, 105.8120),
    ('Đường Lương Ngọc Quyến, Quang Trung', 21.5930, 105.8440),
    ('Đường Hoàng Văn Thụ, Phan Đình Phùng', 21.5970, 105.8470),
    ('Đường Phan Đình Phùng', 21.5890, 105.8480),
    ('Đường Thống Nhất, Tân Thịnh', 21.5760, 105.8290),
    ('Đường Bắc Kạn, Hoàng Văn Thụ', 21.6020, 105.8410),
    ('Đường Cách Mạng Tháng Tám, Phan Đình Phùng', 21.5850, 105.8420),
    ('Đường Tân Thịnh, Tân Thịnh', 21.5730, 105.8240),
    ('Đường Đội Cấn, Trưng Vương', 21.5940, 105.8520),
    ('Đường Minh Cầu, Phan Đình Phùng', 21.5880, 105.8530),
    ('Đường 3/2, Tích Lương', 21.5600, 105.8360),
    ('Tổ 6, Thịnh Đán', 21.5810, 105.8170),
    ('Đường Việt Bắc, Đồng Quang', 21.5980, 105.8350),
]

# ---------------------------------------------------------------- businesses
BUSINESS_TYPES = [
    # prefix, names, roles: (title, skills, rate range), time slots (VN), weight
    (
        'Cà phê',
        [
            'Gió Đồi',
            'Sương Sớm',
            'Lưng Chừng',
            'Đồi Chè',
            'Phố Núi',
            'Một Góc',
            'Hiên Nhà',
            'Mộc Lan',
            'Tĩnh Lặng',
            'Chill Garden',
        ],
        [
            ('Nhân viên pha chế', 'Pha chế,Giao tiếp', (23, 28)),
            ('Phục vụ bàn', 'Phục vụ,Giao tiếp', (22, 26)),
        ],
        [('06:30', '11:00'), ('11:00', '15:00'), ('15:00', '19:00'), ('18:00', '22:30')],
        22,
    ),
    (
        'Trà sữa',
        ['Mây Hồng', 'Tea House', 'Trân Châu Nhỏ', 'Matcha Đồi', 'Bông Gòn', 'Mochi Tea'],
        [('Pha chế trà sữa', 'Pha chế', (22, 26)), ('Thu ngân kiêm phục vụ', 'Thu ngân,Phục vụ', (22, 25))],
        [('09:00', '13:00'), ('13:00', '17:30'), ('17:30', '22:00')],
        14,
    ),
    (
        'Nhà hàng',
        [
            'Lẩu Nấm Rừng',
            'Bếp Nhà Quê',
            'Cơm Niêu Đất',
            'Nướng Ngói',
            'Hải Sản Biển Đông',
            'Gà Đồi Phú Lương',
        ],
        [
            ('Phục vụ nhà hàng', 'Phục vụ,Giao tiếp', (24, 30)),
            ('Phụ bếp', 'Phục vụ', (24, 28)),
            ('Thu ngân', 'Thu ngân', (25, 30)),
        ],
        [('10:00', '14:00'), ('16:30', '22:00'), ('17:00', '21:30')],
        14,
    ),
    (
        'Cửa hàng tiện lợi',
        ['Mart 24h Z115', 'Mini Mart Tân Thịnh', 'Tạp hóa Xanh', 'Smart Mart', 'Mart Đồng Quang'],
        [('Thu ngân ca', 'Thu ngân,Giao tiếp', (22, 26)), ('Sắp xếp hàng hóa', 'Kiểm kho', (22, 25))],
        [('06:00', '12:00'), ('12:00', '18:00'), ('18:00', '23:00')],
        10,
    ),
    (
        'Shop thời trang',
        ['Mây Store', 'Basic Wear', 'Nắng Boutique', 'Urban Style', 'Bé Xinh Kids'],
        [
            ('Nhân viên bán hàng', 'Bán hàng,Tư vấn', (22, 28)),
            ('Đóng gói đơn online', 'Đóng gói,Bán hàng online', (22, 26)),
        ],
        [('08:30', '12:30'), ('13:30', '17:30'), ('17:30', '22:00')],
        9,
    ),
    (
        'Trung tâm Anh ngữ',
        ['Sunshine English', 'Bright Kids', 'Tiếng Anh Ánh Dương', 'IELTS Thái Nguyên'],
        [
            ('Trợ giảng tiếng Anh', 'Tiếng Anh,Trợ giảng', (40, 60)),
            ('Lễ tân tư vấn', 'Lễ tân,Tư vấn', (25, 30)),
        ],
        [('17:30', '19:30'), ('19:30', '21:30'), ('08:00', '11:00'), ('14:00', '17:00')],
        7,
    ),
    (
        'Sự kiện',
        ['Event Hồng Hà', 'Wedding Đồi Chè', 'Sao Mai Event', 'Lễ Hội Xanh'],
        [('Hỗ trợ sự kiện', 'Giao tiếp,Lễ tân', (30, 45)), ('Lễ tân tiệc cưới', 'Lễ tân,Phục vụ', (30, 40))],
        [('07:00', '12:00'), ('16:00', '21:30'), ('09:00', '17:00')],
        7,
    ),
    (
        'Điện máy',
        ['Laptop Thái Nguyên', 'Mobile Center Z115', 'Tin Học Số', 'Phụ Kiện Xanh'],
        [
            ('Tư vấn bán hàng', 'Tư vấn,Bán hàng', (25, 32)),
            ('Kỹ thuật cài đặt máy', 'Cài đặt máy tính', (28, 38)),
        ],
        [('08:00', '12:00'), ('13:30', '17:30'), ('17:30', '21:30')],
        7,
    ),
    (
        'Truyền thông',
        ['Studio Mộc', 'Ánh Sáng Media', 'Pixel Agency', 'Sóng Nhỏ Creative'],
        [
            ('Chụp ảnh sản phẩm', 'Chụp ảnh', (35, 50)),
            ('Thiết kế ấn phẩm', 'Canva,Photoshop', (30, 45)),
            ('Quản lý fanpage', 'Quản lý fanpage,Viết nội dung', (28, 40)),
        ],
        [('08:00', '12:00'), ('13:30', '17:30'), ('18:00', '21:00')],
        5,
    ),
    (
        'Kho vận',
        ['Kho Hàng Gia Sàng', 'Giao Nhanh TN', 'Logistics Túc Duyên'],
        [('Đóng gói kho', 'Đóng gói,Kiểm kho', (23, 28)), ('Kiểm kê hàng', 'Kiểm kho,Excel', (25, 30))],
        [('07:30', '11:30'), ('13:00', '17:00'), ('18:00', '22:00')],
        5,
    ),
]
COMPANY_FORMS = ['', 'Hộ kinh doanh ', 'Công ty TNHH ']

LAST = [
    'Nguyễn',
    'Trần',
    'Lê',
    'Phạm',
    'Hoàng',
    'Vũ',
    'Đặng',
    'Bùi',
    'Đỗ',
    'Ngô',
    'Dương',
    'Lý',
    'Ma',
    'Hà',
    'Nông',
    'Triệu',
    'Lương',
    'Đinh',
]
MIDDLE_F = ['Thị', 'Ngọc', 'Thu', 'Thanh', 'Phương', 'Hồng', 'Khánh', 'Minh', 'Bảo', 'Diệu']
MIDDLE_M = ['Văn', 'Đức', 'Minh', 'Quang', 'Hữu', 'Tuấn', 'Thành', 'Gia', 'Hoàng', 'Trung']
FIRST_F = [
    'Anh',
    'Linh',
    'Trang',
    'Hương',
    'Ngân',
    'Hà',
    'Mai',
    'Thảo',
    'Vy',
    'Chi',
    'Yến',
    'Nhung',
    'Quỳnh',
    'Huyền',
    'Lan',
    'My',
    'Giang',
    'Hạnh',
]
FIRST_M = [
    'Nam',
    'Hùng',
    'Dũng',
    'Long',
    'Tuấn',
    'Đức',
    'Hiếu',
    'Minh',
    'Khoa',
    'Phúc',
    'Quân',
    'Sơn',
    'Thắng',
    'Huy',
    'Trung',
    'Bảo',
    'Việt',
    'Kiên',
]

# Class periods, Vietnam time.
SLOTS = [('06:45', '09:15'), ('09:25', '11:55'), ('13:00', '15:30'), ('15:40', '18:10'), ('18:15', '20:45')]
SLOT_WEIGHTS = [30, 27, 24, 15, 4]

PLANS = [
    # code, name, posts, price, days, description
    ('KHOI_DONG', 'Gói Khởi động', 8, 49_000, 30, 'Cho quán nhỏ tuyển vài ca mỗi tháng'),
    ('TANG_TOC', 'Gói Tăng tốc', 20, 99_000, 30, 'Cho quán cần người đều mỗi tuần'),
    ('DOANH_NGHIEP', 'Gói Doanh nghiệp', 60, 249_000, 60, 'Tuyển nhiều chi nhánh, nhiều ca'),
]
REVIEW_STUDENT = [
    'Làm việc chăm chỉ, đúng giờ',
    'Thân thiện với khách',
    'Nhanh nhẹn, học việc nhanh',
    'Cần chủ động hơn',
    'Rất đáng tin cậy',
    '',
]
REVIEW_EMPLOYER = [
    'Quản lý dễ chịu, trả lương đúng hẹn',
    'Môi trường vui vẻ',
    'Hướng dẫn kỹ',
    'Ca hơi đông khách nhưng ổn',
    'Sẽ quay lại làm tiếp',
    '',
]


def vn_to_utc(day: date, clock: str) -> datetime:
    hour, minute = map(int, clock.split(':'))
    return datetime.combine(day, time(hour, minute)) - VN


def days_between(start: date, end: date):
    day = start
    while day <= end:
        yield day
        day += timedelta(days=1)


def random_moment(rng: random.Random, start: date, end: date) -> datetime:
    """A daytime moment (VN 7:00 to 22:00) between two dates, as naive UTC."""
    span = (end - start).days
    day = start + timedelta(days=rng.randint(0, max(span, 0)))
    return datetime.combine(day, time(rng.randint(7, 21), rng.randint(0, 59))) - VN


def skewed_date(rng: random.Random, start: date, end: date, power: float = 1.8) -> date:
    """Earlier dates more likely: most sign-ups come at the start of the school year."""
    return start + timedelta(days=int(((end - start).days) * rng.random() ** power))


def guard() -> None:
    if (os.getenv('APP_ENV') or '').strip().lower() == 'production' and '--production' not in sys.argv:
        sys.exit('Refusing to run: APP_ENV=production. Pass --production on a demo server only.')
    host = urlparse((os.getenv('DATABASE_URL') or '').replace('postgresql+psycopg', 'postgresql')).hostname
    if host not in {'db', 'localhost', '127.0.0.1', None}:
        sys.exit(f'Refusing to run: database host {host!r} is not local.')


def clean(db) -> int:
    count = db.execute(
        text("DELETE FROM users WHERE username LIKE :prefix ESCAPE '\\'"),
        {'prefix': PREFIX.replace('_', '\\_') + '%'},
    ).rowcount
    db.commit()
    return count


def chunks(rows, size=2000):
    for index in range(0, len(rows), size):
        yield rows[index : index + size]


class Timetable:
    """When a student is busy: weekly classes, exams and shifts already taken."""

    def __init__(self):
        self.weekly: list[tuple[int, str, str]] = []
        self.fixed: list[tuple[datetime, datetime]] = []

    def free(self, start: datetime, end: datetime) -> bool:
        day = (start + VN).date()
        if SEMESTER_START <= day <= CLASSES_END:
            s_clock, e_clock = (start + VN).strftime('%H:%M'), (end + VN).strftime('%H:%M')
            for weekday, a, b in self.weekly:
                if weekday == day.weekday() and a < e_clock and s_clock < b:
                    return False
        return all(not (a < end and start < b) for a, b in self.fixed)


def build(db) -> dict:
    rng = random.Random(SEED)
    now = datetime.utcnow()
    today = (now + VN).date()
    password_hash = pwd_context.hash(PASSWORD)
    admin = db.query(models.User).filter_by(role='ADMIN').order_by(models.User.created_at).first()

    # ---------------- plans
    plans = {}
    for code, name, posts, price, days, description in PLANS:
        plan = db.query(models.EmployerPlan).filter_by(code=code).first()
        if not plan:
            plan = models.EmployerPlan(
                code=code,
                name=name,
                post_limit=posts,
                price=price,
                duration_days=days,
                description=description,
            )
            db.add(plan)
            db.flush()
        plan.is_active = True
        plans[code] = plan
    free_plan = db.query(models.EmployerPlan).filter_by(code='FREE').one()

    users, students, employers, schedules = [], [], [], []
    shifts, applications, reviews, follows = [], [], [], []
    payments, ledger, subscriptions = [], [], []

    # ---------------- students
    student_rows = []
    timetables: dict[uuid.UUID, Timetable] = {}
    uni_names = [u[0] for u in UNIVERSITIES]
    uni_weights = [u[1] for u in UNIVERSITIES]
    used_names = set()
    for index in range(1, N_STUDENTS + 1):
        uid = uuid.uuid4()
        female = rng.random() < 0.48
        while True:
            name = f'{rng.choice(LAST)} {rng.choice(MIDDLE_F if female else MIDDLE_M)} {rng.choice(FIRST_F if female else FIRST_M)}'
            if name not in used_names or rng.random() < 0.15:
                break
        used_names.add(name)
        university = rng.choices(uni_names, uni_weights)[0]
        if university.endswith('(ICTU)'):
            major = rng.choices(list(ICTU_MAJORS), ICTU_SHARE)[0]
            courses = ICTU_MAJORS[major]
        else:
            options = OTHER_MAJORS[university]
            major = rng.choice(list(options))
            courses = options[major]
        _, _, lat, lng = next(u for u in UNIVERSITIES if u[0] == university)
        skills = set(rng.sample(COMMON_SKILLS, rng.randint(2, 4)))
        skills.update(rng.sample(MAJOR_SKILLS.get(major, TECH_SKILLS), rng.randint(1, 2)))
        joined = skewed_date(rng, DATA_START, min(today, date(2026, 11, 30)))
        created = min(random_moment(rng, joined, joined), now - timedelta(hours=1))
        users.append(
            {
                'id': uid,
                'username': f'{PREFIX}sv{index:03d}',
                'email': f'{PREFIX}sv{index:03d}@mock.edushift.local',
                'password_hash': password_hash,
                'role': 'STUDENT',
                'is_active': True,
                'token_version': 0,
                'created_at': created,
            }
        )
        students.append(
            {
                'user_id': uid,
                'full_name': name,
                'phone': '09' + ''.join(str(rng.randint(0, 9)) for _ in range(8)),
                'university': university,
                'major': major,
                'skills': ','.join(sorted(skills)),
                'latitude': lat + rng.uniform(-0.012, 0.012),
                'longitude': lng + rng.uniform(-0.012, 0.012),
            }
        )
        # Weekly timetable: 4 to 7 class periods, Monday to Saturday.
        table = Timetable()
        all_courses = courses + rng.sample(GENERAL_COURSES, 2)
        taken = set()
        for course in rng.sample(all_courses, k=min(len(all_courses), rng.randint(4, 6))):
            for _ in range(1 if rng.random() < 0.7 else 2):
                for _attempt in range(10):
                    weekday = rng.choices(range(6), [18, 18, 18, 18, 17, 11])[0]
                    slot = rng.choices(range(len(SLOTS)), SLOT_WEIGHTS)[0]
                    if (weekday, slot) not in taken:
                        taken.add((weekday, slot))
                        a, b = SLOTS[slot]
                        table.weekly.append((weekday, a, b))
                        room = f'{rng.choice("ABC")}{rng.randint(1, 5)}-{rng.randint(1, 5)}{rng.randint(0, 1)}{rng.randint(1, 9)}'
                        for day in days_between(SEMESTER_START, CLASSES_END):
                            if day.weekday() == weekday:
                                schedules.append(
                                    {
                                        'id': uuid.uuid4(),
                                        'student_id': uid,
                                        'start_time': vn_to_utc(day, a),
                                        'end_time': vn_to_utc(day, b),
                                        'title': f'{course} · Phòng {room}',
                                        'type': 'STUDY',
                                        'source': 'MANUAL',
                                    }
                                )
                        break
        # Summer classes for some, in August before the semester.
        if rng.random() < 0.25:
            course = rng.choice(all_courses)
            weekday_a, weekday_b = rng.sample(range(5), 2)
            a, b = SLOTS[rng.choice([0, 2])]
            for day in days_between(DATA_START, SEMESTER_START - timedelta(days=1)):
                if day.weekday() in (weekday_a, weekday_b):
                    table.fixed.append((vn_to_utc(day, a), vn_to_utc(day, b)))
                    schedules.append(
                        {
                            'id': uuid.uuid4(),
                            'student_id': uid,
                            'start_time': vn_to_utc(day, a),
                            'end_time': vn_to_utc(day, b),
                            'title': f'Học hè: {course}',
                            'type': 'STUDY',
                            'source': 'MANUAL',
                        }
                    )
        # January exams.
        exam_days = sorted(rng.sample(list(days_between(*EXAMS)), rng.randint(4, 6)))
        for course, day in zip(rng.sample(all_courses, len(exam_days)), exam_days, strict=False):
            a = rng.choice(['07:30', '09:30', '13:30', '15:30'])
            start = vn_to_utc(day, a)
            table.fixed.append((start, start + timedelta(minutes=90)))
            schedules.append(
                {
                    'id': uuid.uuid4(),
                    'student_id': uid,
                    'start_time': start,
                    'end_time': start + timedelta(minutes=90),
                    'title': f'Thi: {course}',
                    'type': 'BUSY',
                    'source': 'MANUAL',
                }
            )
        # A club meeting or two marked busy.
        if rng.random() < 0.35:
            weekday = rng.choice([5, 6])
            for day in days_between(SEMESTER_START, CLASSES_END):
                if day.weekday() == weekday and rng.random() < 0.5:
                    start = vn_to_utc(day, '08:00')
                    table.fixed.append((start, start + timedelta(hours=3)))
                    schedules.append(
                        {
                            'id': uuid.uuid4(),
                            'student_id': uid,
                            'start_time': start,
                            'end_time': start + timedelta(hours=3),
                            'title': rng.choice(['Sinh hoạt CLB', 'Tình nguyện', 'Họp lớp']),
                            'type': 'BUSY',
                            'source': 'MANUAL',
                        }
                    )
        timetables[uid] = table
        student_rows.append((uid, created, university, major))

    # ---------------- employers, shifts, applications
    type_weights = [t[4] for t in BUSINESS_TYPES]
    used_companies = set()
    employer_rows = []
    for index in range(1, N_EMPLOYERS + 1):
        kind = rng.choices(BUSINESS_TYPES, type_weights)[0]
        prefix, names, roles, slots, _ = kind
        for _ in range(50):
            company = f'{prefix} {rng.choice(names)}'
            if company in used_companies:
                company = (
                    f'{company} {rng.choice(["Cơ sở 2", "Z115", "Tân Thịnh", "Quang Trung", "Đồng Quang"])}'
                )
            if company not in used_companies:
                break
        used_companies.add(company)
        street, lat, lng = rng.choice(STREETS)
        uid = uuid.uuid4()
        joined = skewed_date(rng, DATA_START, min(today, date(2026, 11, 20)), 1.5)
        created = min(random_moment(rng, joined, joined), now - timedelta(hours=1))
        users.append(
            {
                'id': uid,
                'username': f'{PREFIX}dn{index:03d}',
                'email': f'{PREFIX}dn{index:03d}@mock.edushift.local',
                'password_hash': password_hash,
                'role': 'EMPLOYER',
                'is_active': True,
                'token_version': 0,
                'created_at': created,
            }
        )
        employers.append(
            {
                'user_id': uid,
                'company_name': rng.choice(COMPANY_FORMS) + company
                if prefix in ('Sự kiện', 'Kho vận', 'Truyền thông')
                else company,
                'tax_code': ''.join(str(rng.randint(0, 9)) for _ in range(10)),
                'address': f'Số {rng.randint(2, 380)} {street}, TP Thái Nguyên',
                'phone': '0208' + ''.join(str(rng.randint(0, 9)) for _ in range(7)),
                'is_verified': rng.random() < 0.93,
                'is_simulated': False,
                'balance': 0,
            }
        )
        activity = rng.choices(['free', 'light', 'regular', 'busy'], [22, 30, 33, 15])[0]
        employer_rows.append(
            {
                'id': uid,
                'created': created,
                'kind': kind,
                'lat': lat,
                'lng': lng,
                'street': street,
                'activity': activity,
                'company': company,
            }
        )

    student_list = [row[0] for row in student_rows]
    student_created = {row[0]: row[1] for row in student_rows}
    student_skills = {s['user_id']: set(s['skills'].split(',')) for s in students}
    employer_shift_times: dict[uuid.UUID, list[datetime]] = {}
    completed_pairs = []
    for employer in employer_rows:
        prefix, names, roles, slots, _ = employer['kind']
        per_week = {'free': 0.35, 'light': 0.9, 'regular': 1.8, 'busy': 3.6}[employer['activity']]
        start_day = (employer['created'] + VN).date() + timedelta(days=1)
        weeks = max(((DATA_END - start_day).days) / 7, 0)
        count = max(1, int(round(weeks * per_week * rng.uniform(0.8, 1.2))))
        if employer['activity'] == 'free':
            count = min(count, 5)
        created_times = []
        for _ in range(count):
            day = start_day + timedelta(days=rng.randint(0, max((DATA_END - start_day).days, 0)))
            title, skills, (low, high) = rng.choice(roles)
            a, b = rng.choice(slots)
            start, end = vn_to_utc(day, a), vn_to_utc(day, b)
            if end <= start:
                end += timedelta(days=1)
            posted = max(
                employer['created'] + timedelta(hours=2),
                start - timedelta(days=rng.randint(1, 8), hours=rng.randint(0, 12)),
            )
            if posted > now:
                # Upcoming shifts were posted ahead, some time before today.
                if (start - now).days > 21 and rng.random() < 0.5:
                    continue
                posted = max(
                    employer['created'] + timedelta(hours=2), now - timedelta(hours=rng.randint(2, 240))
                )
            if posted >= start:
                continue
            seats = rng.choices([1, 2, 3, 4, 5], [30, 32, 20, 10, 8])[0]
            past = end < now
            sid = uuid.uuid4()
            status = 'OPEN'
            if rng.random() < 0.03:
                status = 'CANCELLED'
            shift = {
                'id': sid,
                'employer_id': employer['id'],
                'title': title,
                'description': f'{title} tại {employer["company"]}. Có hướng dẫn trước ca, hỗ trợ đồ uống. Lương trả cuối ca hoặc cuối tuần.',
                'location': f'{employer["company"]} · {employer["street"]}',
                'start_time': start,
                'end_time': end,
                'hourly_rate': float(rng.randint(low, high) * 1000),
                'required_workers': seats,
                'required_skills': skills,
                'latitude': employer['lat'] + rng.uniform(-0.002, 0.002),
                'longitude': employer['lng'] + rng.uniform(-0.002, 0.002),
                'status': status,
                'created_at': posted,
            }
            created_times.append(posted)
            # Applicants: students who had joined, are free then, and fit by skill more often than not.
            need = set(skills.split(','))
            pool = [
                sid_
                for sid_ in rng.sample(student_list, 60)
                if student_created[sid_] < posted and timetables[sid_].free(start, end)
            ]
            pool.sort(key=lambda s: -len(student_skills[s] & need) + rng.random() * 1.5)
            applicants = pool[: min(len(pool), seats + rng.choices([0, 1, 2, 3, 5], [15, 25, 25, 20, 15])[0])]
            accepted = 0
            for student_id in applicants:
                applied = posted + timedelta(hours=rng.randint(1, 40))
                if applied >= start:
                    applied = posted + (start - posted) / 2
                if applied > now:
                    continue
                if status == 'CANCELLED':
                    app_status = 'WITHDRAWN' if rng.random() < 0.5 else 'REJECTED'
                elif (
                    accepted < seats
                    and timetables[student_id].free(start, end)
                    and (past or rng.random() < 0.55)
                ):
                    accepted += 1
                    app_status = 'COMPLETED' if past else 'ACCEPTED'
                else:
                    app_status = (
                        rng.choices(['REJECTED', 'WITHDRAWN'], [80, 20])[0]
                        if past
                        else rng.choices(['PENDING', 'INVITED', 'WITHDRAWN'], [80, 12, 8])[0]
                    )
                overlap = len(student_skills[student_id] & need)
                aid = uuid.uuid4()
                row = {
                    'id': aid,
                    'student_id': student_id,
                    'shift_id': sid,
                    'match_score': float(min(98, 55 + 12 * overlap + rng.randint(0, 15))),
                    'match_reasons': f'Rảnh đúng giờ ca, đáp ứng {overlap}/{len(need)} kỹ năng',
                    'status': app_status,
                    'applied_at': applied,
                }
                if app_status in ('COMPLETED', 'ACCEPTED'):
                    timetables[student_id].fixed.append((start, end))
                    schedules.append(
                        {
                            'id': uuid.uuid4(),
                            'student_id': student_id,
                            'start_time': start,
                            'end_time': end,
                            'title': f'Ca làm: {title}',
                            'type': 'WORK',
                            'source': 'SHIFT',
                            'application_id': aid,
                        }
                    )
                if app_status == 'COMPLETED':
                    row['checked_in_at'] = start + timedelta(minutes=rng.randint(-10, 8))
                    row['checked_out_at'] = end + timedelta(minutes=rng.randint(-5, 15))
                    row['completed_at'] = row['checked_out_at'] + timedelta(minutes=rng.randint(5, 240))
                    completed_pairs.append((aid, student_id, employer['id'], row['completed_at']))
                applications.append(row)
            if status != 'CANCELLED':
                if past:
                    shift['status'] = 'CLOSED'
                elif accepted >= seats:
                    shift['status'] = 'FULL'
            shifts.append(shift)
        employer_shift_times[employer['id']] = sorted(created_times)

    # ---------------- reviews and ratings
    student_ratings, employer_ratings = defaultdict(list), defaultdict(list)
    for aid, student_id, employer_id, done in completed_pairs:
        if rng.random() < 0.8:
            rating = rng.choices([5, 4, 3, 2], [55, 32, 10, 3])[0]
            student_ratings[student_id].append(rating)
            reviews.append(
                {
                    'id': uuid.uuid4(),
                    'application_id': aid,
                    'reviewer_role': 'EMPLOYER',
                    'rating': rating,
                    'comment': rng.choice(REVIEW_STUDENT),
                    'created_at': done + timedelta(hours=rng.randint(1, 48)),
                }
            )
        if rng.random() < 0.6:
            rating = rng.choices([5, 4, 3, 2], [50, 35, 12, 3])[0]
            employer_ratings[employer_id].append(rating)
            reviews.append(
                {
                    'id': uuid.uuid4(),
                    'application_id': aid,
                    'reviewer_role': 'STUDENT',
                    'rating': rating,
                    'comment': rng.choice(REVIEW_EMPLOYER),
                    'created_at': done + timedelta(hours=rng.randint(1, 72)),
                }
            )
    for student in students:
        values = student_ratings.get(student['user_id'])
        student['average_rating'] = round(sum(values) / len(values), 2) if values else None
    for employer in employers:
        values = employer_ratings.get(employer['user_id'])
        employer['average_rating'] = round(sum(values) / len(values), 2) if values else None

    # ---------------- follows
    employer_ids = [e['id'] for e in employer_rows]
    for student_id in student_list:
        for employer_id in rng.sample(employer_ids, rng.choices([0, 1, 2, 3, 4], [35, 25, 20, 12, 8])[0]):
            follows.append(
                {
                    'student_id': student_id,
                    'employer_id': employer_id,
                    'created_at': max(
                        student_created[student_id],
                        next(e['created'] for e in employer_rows if e['id'] == employer_id),
                    )
                    + timedelta(days=rng.randint(1, 30)),
                }
            )
    follows = [f for f in follows if f['created_at'] < now]

    # ---------------- plans, payments, balance
    plan_list = [plans['KHOI_DONG'], plans['TANG_TOC'], plans['DOANH_NGHIEP']]
    balances = {}
    for employer, row in zip(employers, employer_rows, strict=True):
        eid = row['id']
        uses_balance = rng.random() < 0.6
        preferred = {
            'free': plan_list[0],
            'light': rng.choices(plan_list, [60, 35, 5])[0],
            'regular': rng.choices(plan_list, [20, 65, 15])[0],
            'busy': rng.choices(plan_list, [5, 45, 50])[0],
        }[row['activity']]
        balance = 0
        sub = {
            'plan': free_plan,
            'limit': None,
            'used': 0,
            'free_used': 0,
            'started': row['created'],
            'expires': None,
            'name': None,
            'price': None,
        }

        def add_ledger(kind, amount, when, payment_id=None, actor=None, note=None, eid=eid):
            nonlocal balance
            balance += amount
            ledger.append(
                {
                    'id': uuid.uuid4(),
                    'employer_id': eid,
                    'kind': kind,
                    'amount': amount,
                    'balance_after': balance,
                    'payment_id': payment_id,
                    'actor_id': actor,
                    'note': note,
                    'created_at': when,
                }
            )

        def payment(kind, amount, when, plan=None, provider='MOCK', status='SUCCEEDED', eid=eid):
            pid = uuid.uuid4()
            confirmed = when + timedelta(minutes=rng.randint(1, 6)) if status == 'SUCCEEDED' else None
            payments.append(
                {
                    'id': pid,
                    'employer_id': eid,
                    'kind': kind,
                    'plan_id': plan.id if plan else None,
                    'amount': amount,
                    'post_limit': plan.post_limit if plan else None,
                    'duration_days': plan.duration_days if plan else 0,
                    'plan_name': plan.name if plan else 'Nạp số dư',
                    'status': status,
                    'provider': provider,
                    'provider_ref': ('BAL-' if provider == 'BALANCE' else 'MOCK-')
                    + uuid.uuid4().hex[:10].upper(),
                    'provider_event_id': f'mock:{pid}'
                    if provider == 'MOCK' and status != 'PENDING'
                    else None,
                    'method': 'BALANCE'
                    if provider == 'BALANCE'
                    else (
                        rng.choices(['QR', 'CARD', 'WALLET'], [55, 20, 25])[0]
                        if status == 'SUCCEEDED'
                        else None
                    ),
                    'created_at': when,
                    'confirmed_at': confirmed if status != 'EXPIRED' else None,
                    'expires_at': when + timedelta(minutes=15) if provider == 'MOCK' else None,
                }
            )
            return pid, confirmed or when

        def grant(plan, when, pid_time, sub=sub):
            renewing = sub['plan'].id == plan.id and sub['expires'] and sub['expires'] > when
            sub['plan'] = plan
            if renewing:
                sub['limit'] += plan.post_limit
                sub['expires'] += timedelta(days=plan.duration_days)
            else:
                sub['used'] = 0
                sub['limit'] = plan.post_limit
                sub['started'] = pid_time
                sub['expires'] = pid_time + timedelta(days=plan.duration_days)
            sub['name'], sub['price'] = plan.name, plan.price

        if rng.random() < 0.12 and admin:
            add_ledger(
                'ADMIN_CREDIT',
                50_000,
                row['created'] + timedelta(hours=3),
                actor=admin.id,
                note='Khuyến mãi khai trương',
            )

        for posted in employer_shift_times[eid]:
            active = sub['plan'].code != 'FREE' and sub['expires'] and sub['expires'] > posted
            if not active and sub['plan'].code != 'FREE':
                sub['plan'], sub['limit'], sub['expires'] = free_plan, None, None
                sub['used'] = sub['free_used']
            if active and sub['used'] < sub['limit']:
                sub['used'] += 1
                continue
            if not active and sub['free_used'] < 5:
                sub['free_used'] += 1
                sub['used'] = sub['free_used']
                continue
            # Out of posts: buy, a little before this shift goes up.
            when = posted - timedelta(minutes=rng.randint(10, 180))
            plan = preferred if rng.random() < 0.8 else rng.choice(plan_list)
            if rng.random() < 0.15:  # an abandoned attempt first
                payment(
                    'PLAN',
                    plan.price,
                    when - timedelta(minutes=30),
                    plan,
                    status=rng.choice(['FAILED', 'CANCELLED', 'EXPIRED']),
                )
            if uses_balance:
                if balance < plan.price:
                    amount = rng.choice(
                        [
                            a
                            for a in (100_000, 200_000, 300_000, 500_000, 1_000_000)
                            if a >= plan.price - balance
                        ]
                    )
                    pid, paid = payment('TOPUP', amount, when - timedelta(minutes=5))
                    add_ledger('TOPUP', amount, paid, pid)
                pid, paid = payment('PLAN', plan.price, when, plan, provider='BALANCE')
                add_ledger('PURCHASE', -plan.price, paid, pid, note=plan.name)
            else:
                pid, paid = payment('PLAN', plan.price, when, plan)
            grant(plan, posted, paid)
            sub['used'] += 1
        # Some top up ahead of time and keep money on the balance.
        if uses_balance and rng.random() < 0.35:
            last = max(
                [entry['created_at'] for entry in ledger if entry['employer_id'] == eid] + [row['created']]
            )
            when = last + (now - last) * rng.uniform(0.2, 0.9)
            if when < now:
                amount = rng.choice([100_000, 200_000, 300_000])
                pid, paid = payment('TOPUP', amount, when)
                add_ledger('TOPUP', amount, paid, pid)
        # A few orders left open or unpaid recently.
        if rng.random() < 0.05:
            payment('TOPUP', 200_000, now - timedelta(minutes=rng.randint(1, 10)), status='PENDING')
        if sub['plan'].code != 'FREE' and sub['expires'] and sub['expires'] <= now:
            sub['plan'], sub['limit'], sub['expires'], sub['name'], sub['price'] = (
                free_plan,
                None,
                None,
                None,
                None,
            )
            sub['used'] = sub['free_used']
        employer['balance'] = balance
        balances[eid] = balance
        subscriptions.append(
            {
                'employer_id': eid,
                'plan_id': sub['plan'].id,
                'posts_used': sub['used'],
                'free_posts_used': sub['free_used'],
                'purchased_post_limit': sub['limit'],
                'purchased_name': sub['name'],
                'purchased_price': sub['price'],
                'started_at': sub['started'],
                'expires_at': sub['expires'],
            }
        )

    # ---------------- write
    def normalized(rows):
        keys = set().union(*(row.keys() for row in rows)) if rows else set()
        return [{key: row.get(key) for key in keys} for row in rows]

    for model, rows in [
        (models.User, users),
        (models.Student, students),
        (models.Employer, employers),
        (models.JobShift, shifts),
        (models.Application, applications),
        (models.Schedule, schedules),
        (models.Review, reviews),
        (models.EmployerFollow, follows),
        (models.EmployerPayment, payments),
        (models.WalletTransaction, ledger),
        (models.EmployerSubscription, subscriptions),
    ]:
        for part in chunks(normalized(rows)):
            db.execute(insert(model), part)
    db.commit()
    return {
        'students': len(students),
        'employers': len(employers),
        'schedules': len(schedules),
        'shifts': len(shifts),
        'applications': len(applications),
        'completed': len(completed_pairs),
        'reviews': len(reviews),
        'follows': len(follows),
        'payments': len(payments),
        'wallet_rows': len(ledger),
        'balance_total': sum(balances.values()),
    }


def main() -> None:
    guard()
    db = SessionLocal()
    try:
        removed = clean(db)
        print(f'Removed {removed} earlier mock accounts.')
        if '--clean' in sys.argv:
            return
        summary = build(db)
        for key, value in summary.items():
            print(f'{key:>14}: {value:,}')
        print(f'Log in as {PREFIX}sv001 or {PREFIX}dn001 with password {PASSWORD}')
    finally:
        db.close()


if __name__ == '__main__':
    main()
