"""What the EduShift assistant knows about the product, and how a question finds the right part.

Each entry is a short, self-contained piece written from the user guide. `roles` says who it is for:
'all' (everyone), 'guest' (not signed in), 'STUDENT', 'EMPLOYER' or 'ADMIN'. `link` is the page the
answer should point to; every link must be a real page of the web app (a test checks this).

Retrieval is BM25 over the title, keywords and text, matched without Vietnamese accents so
"dang ky" finds "đăng ký". No embedding service is needed.
"""

import math
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass


@dataclass(frozen=True)
class Entry:
    id: str
    roles: tuple[str, ...]
    title: str
    text: str
    link: str
    link_label: str
    keywords: str = ''


ALL = ('all',)
STUDENT = ('STUDENT', 'guest')
EMPLOYER = ('EMPLOYER',)
ADMIN = ('ADMIN',)

ENTRIES: list[Entry] = [
    # --- Everyone -------------------------------------------------------------------------------
    Entry(
        'about',
        ALL,
        'EduShift là gì',
        'EduShift ghép sinh viên với ca làm thêm không trùng lịch học. Sinh viên khai báo lịch học, '
        'EduShift gợi ý ca hợp lịch kèm mức phù hợp; doanh nghiệp nhỏ, quán ăn, cửa hàng đăng ca và chọn '
        'ứng viên được xếp hạng. Dùng trên web edushift.site; sinh viên có thêm app Android.',
        '/',
        'Trang chủ',
        'giới thiệu web gì ứng dụng nền tảng làm thêm part-time app android',
    ),
    Entry(
        'register',
        ('guest', 'all'),
        'Đăng ký tài khoản',
        'Mở trang Đăng ký, chọn Sinh viên hoặc Doanh nghiệp. Sinh viên nhập họ tên, mã sinh viên (dùng làm '
        'tên đăng nhập), email và mật khẩu từ 8 ký tự có cả chữ và số. Doanh nghiệp nhập tên doanh nghiệp, '
        'mã số thuế, email và mật khẩu. Tích ô đồng ý điều khoản, bấm Gửi mã xác nhận rồi nhập mã OTP gửi '
        'về email.',
        '/register',
        'Đăng ký',
        'tạo tài khoản đăng kí tk otp mã xác nhận mssv mã sinh viên',
    ),
    Entry(
        'otp',
        ALL,
        'Không nhận được mã OTP, quên mật khẩu',
        'Chưa thấy mã OTP thì xem thư mục Spam, kiểm tra email gõ đúng chưa, chờ một lúc rồi bấm gửi lại '
        'mã. Quên mật khẩu thì mở Đăng nhập, chọn Quên mật khẩu, nhập email và mã OTP để đặt mật khẩu mới. '
        'Đừng đưa mã OTP hay mật khẩu cho ai, kể cả người nhận là nhân viên EduShift.',
        '/forgot-password',
        'Quên mật khẩu',
        'otp mã không nhận được spam thư rác quên mật khẩu đặt lại đổi mật khẩu',
    ),
    Entry(
        'login',
        ALL,
        'Đăng nhập',
        'Sinh viên đăng nhập bằng email hoặc mã sinh viên; doanh nghiệp và quản trị viên dùng email hoặc '
        'tên đăng nhập. Nhập sai nhiều lần liên tiếp sẽ bị tạm khoá vài phút.',
        '/login',
        'Đăng nhập',
        'đăng nhập login không vào được bị khoá sai mật khẩu',
    ),
    Entry(
        'support',
        ALL,
        'Liên hệ hỗ trợ',
        'Cần người của EduShift hỗ trợ (lỗi tài khoản, ca làm, thanh toán, khiếu nại) thì mở trang Hỗ trợ để '
        'lấy email liên hệ. Ghi kèm mã ca, thời điểm và mô tả ngắn để được kiểm tra nhanh. Yêu cầu về dữ '
        'liệu cá nhân cũng gửi tới email này.',
        '/support',
        'Hỗ trợ',
        'liên hệ hỗ trợ khiếu nại báo lỗi gặp người thật nhân viên',
    ),
    Entry(
        'privacy',
        ALL,
        'Dữ liệu cá nhân',
        'EduShift xử lý dữ liệu theo Chính sách quyền riêng tư. Trong Hồ sơ cá nhân, thẻ Dữ liệu & tài '
        'khoản, bạn tải được bản sao dữ liệu của mình hoặc xoá tài khoản. Lịch học của sinh viên không hiện '
        'cho doanh nghiệp; doanh nghiệp chỉ thấy ứng viên có rảnh vào giờ ca hay không.',
        '/privacy',
        'Chính sách quyền riêng tư',
        'quyền riêng tư dữ liệu cá nhân bảo mật xoá tài khoản tải dữ liệu riêng tư',
    ),
    Entry(
        'profile',
        ALL,
        'Hồ sơ cá nhân',
        'Hồ sơ cá nhân có ba thẻ: Thông tin (tên, trường, kỹ năng, mã số thuế với doanh nghiệp), Bảo mật '
        '(đổi mật khẩu, đăng xuất mọi thiết bị) và Dữ liệu & tài khoản (tải dữ liệu, xoá tài khoản).',
        '/profile',
        'Hồ sơ cá nhân',
        'hồ sơ thông tin cá nhân đổi mật khẩu kỹ năng ảnh đại diện đăng xuất',
    ),
    # --- Students (guests see these too, to know what they get) -----------------------------------
    Entry(
        'schedule',
        STUDENT,
        'Khai báo lịch học và lịch rảnh',
        'Vào Lịch học, bấm Thêm lịch và chọn loại Lịch học, Bận hoặc Rảnh. Lịch hiện theo tuần, dùng mũi '
        'tên để xem tuần khác. Khai báo lịch quanh ngày làm thì mức phù hợp chính xác hơn; chưa khai báo thì '
        'ca vẫn hiện nhưng xếp thấp hơn.',
        '/student/schedule',
        'Lịch học',
        'lịch học thời khoá biểu tkb lịch rảnh lịch bận thêm lịch khai báo',
    ),
    Entry(
        'school-sync',
        STUDENT,
        'Đồng bộ lịch trường',
        'Trong trang Lịch học, bấm Đồng bộ lịch trường để lấy thời khoá biểu từ cổng trường. Tài khoản và '
        'mật khẩu cổng trường được gửi tới dịch vụ lichhocsv.com, không do EduShift quản lý, và EduShift '
        'không lưu mật khẩu này. Phải tích ô đồng ý mới đồng bộ được; lịch bạn tự thêm vẫn được giữ. Không '
        'muốn chia sẻ mật khẩu thì nhập lịch tay.',
        '/student/schedule',
        'Lịch học',
        'đồng bộ lịch trường cổng trường lichhocsv mật khẩu trường tự động lấy lịch',
    ),
    Entry(
        'fit',
        STUDENT,
        'Mức phù hợp của ca',
        'Mỗi ca có mức phù hợp, ví dụ "85% phù hợp", tính từ lịch rảnh (60 điểm khi có lịch quanh ngày ca, '
        '30 khi chưa khai báo), kỹ năng (25), đánh giá (15) và khoảng cách. Ca trùng giờ học hoặc giờ bận có '
        'nhãn "Trùng lịch học" và xếp cuối. Trang Tìm ca mặc định xếp theo Hợp lịch nhất.',
        '/student/shifts',
        'Tìm ca',
        'mức phù hợp điểm phần trăm % trùng lịch học xếp hạng hợp lịch gợi ý',
    ),
    Entry(
        'find-apply',
        STUDENT,
        'Tìm ca và ứng tuyển',
        'Vào Tìm ca, lọc theo từ khoá và ngày; bấm Thêm bộ lọc để lọc lương tối thiểu hoặc kỹ năng. Mở một '
        'ca để xem giờ, lương, địa chỉ, rồi bấm Ứng tuyển ca này. Ca trùng lịch đã khai báo chỉ bị cảnh báo, '
        'bạn vẫn gửi đơn được; ca trùng giờ với ca bạn đã nhận thì không ứng tuyển được.',
        '/student/shifts',
        'Tìm ca',
        'tìm ca ứng tuyển nộp đơn xin việc bộ lọc lương việc làm',
    ),
    Entry(
        'invite',
        STUDENT,
        'Lời mời nhận ca',
        'Doanh nghiệp có thể mời bạn trực tiếp. Lời mời hiện trong thông báo và trên trang ca với dòng "Bạn '
        'được mời nhận ca này"; bấm Nhận ca để thêm vào lịch, hoặc Từ chối.',
        '/notifications',
        'Thông báo',
        'lời mời được mời nhận ca từ chối thông báo',
    ),
    Entry(
        'my-shifts',
        STUDENT,
        'Ca của tôi, check-in và xin nghỉ',
        'Ca của tôi chia ba thẻ: Sắp tới, Đang chờ, Đã kết thúc. Đến giờ làm bấm Check-in, xong ca bấm '
        'Check-out; doanh nghiệp xác nhận chấm công rồi bạn đánh giá doanh nghiệp. Không đi được thì bấm Xin '
        'nghỉ và ghi lý do; doanh nghiệp duyệt thì ca mới được gỡ khỏi lịch.',
        '/student/applications',
        'Ca của tôi',
        'ca của tôi check in check out chấm công xin nghỉ huỷ ca đánh giá đơn đã nộp trạng thái',
    ),
    Entry(
        'following',
        ('STUDENT',),
        'Theo dõi doanh nghiệp',
        'Mở hồ sơ một doanh nghiệp và bấm Theo dõi để nhận thông báo khi họ đăng ca mới. Danh sách nằm ở '
        'trang Đang theo dõi.',
        '/student/following',
        'Đang theo dõi',
        'theo dõi follow doanh nghiệp yêu thích',
    ),
    Entry(
        'simulated-student',
        STUDENT,
        'Doanh nghiệp mô phỏng',
        'Doanh nghiệp có nhãn [Mô phỏng] do EduShift tạo để demo: ca của họ không có thật và không trả '
        'lương, và họ không có dấu đã xác minh.',
        '/student/shifts',
        'Tìm ca',
        'mô phỏng demo giả không có thật nhãn',
    ),
    # --- Businesses -----------------------------------------------------------------------------
    Entry(
        'tax-code',
        ('EMPLOYER', 'guest'),
        'Mã số thuế',
        'Doanh nghiệp đăng ký kèm mã số thuế để quản trị viên đối chiếu trên trang của Tổng cục Thuế. Có ba '
        'dạng: công ty 10 số, chi nhánh 10 số kèm 3 số (ví dụ 0300588569-001), hộ kinh doanh 12 số. Chỉ chủ '
        'tài khoản và quản trị viên xem được mã. Đã duyệt thì không tự đổi mã được, cần đổi hãy liên hệ hỗ trợ.',
        '/profile',
        'Hồ sơ cá nhân',
        'mã số thuế mst tax hộ kinh doanh chi nhánh không hợp lệ',
    ),
    Entry(
        'approval',
        ('EMPLOYER', 'guest'),
        'Chờ duyệt',
        'Sau khi đăng ký, trang Tổng quan hiện khung "Tài khoản đang chờ duyệt" và chưa đăng ca được. Thiếu mã '
        'số thuế thì điền ở Hồ sơ cá nhân, vì thiếu mã quản trị viên không duyệt được. Bạn nhận thông báo khi '
        'được duyệt.',
        '/dashboard',
        'Tổng quan',
        'chờ duyệt xác minh chưa được duyệt không đăng ca được bao lâu',
    ),
    Entry(
        'plans',
        ('EMPLOYER', 'guest'),
        'Lượt đăng ca và gói',
        'Mỗi doanh nghiệp có 5 lượt đăng ca miễn phí. Hết lượt thì nút đăng ca đổi thành Mua thêm lượt; bảng '
        'giá ghi số lượt, thời hạn và giá mỗi ca của từng gói. Thanh toán hiện là cổng giả lập, không trừ '
        'tiền thật. Lịch sử mua gói nằm ở trang Giao dịch.',
        '/pricing',
        'Bảng giá',
        'gói lượt đăng ca miễn phí phí giá mua thêm thanh toán trừ tiền hết lượt bảng giá giao dịch',
    ),
    Entry(
        'post-shift',
        EMPLOYER,
        'Đăng ca',
        'Vào Ca làm việc, bấm Đăng ca mới. Nhập tên vị trí, ngày giờ, lương mỗi giờ, số người cần; chọn Một '
        'ngày hoặc Nhiều ngày để đăng cùng lúc nhiều ca giống nhau; nhập địa chỉ, mô tả và kỹ năng. Khung '
        '"Sinh viên sẽ thấy" bên phải cho xem trước. Bấm Đăng ca & tìm ứng viên; sinh viên phù hợp nhận thông '
        'báo ngay.',
        '/shifts/new',
        'Đăng ca mới',
        'đăng ca tạo ca tin tuyển dụng nhiều ngày lặp lại sửa ca',
    ),
    Entry(
        'manage-shifts',
        EMPLOYER,
        'Quản lý ca: đóng tuyển, mở lại',
        'Trong Ca làm việc, nút chính của mỗi ca là Xem ứng viên. Bấm Đóng tuyển khi đã đủ người: lời mời chưa '
        'trả lời bị huỷ, người đã nhận vẫn giữ ca. Bấm Mở lại khi cần thêm người. Ca tự chuyển sang Đã đủ '
        'người khi nhận đủ số lượng.',
        '/shifts',
        'Ca làm việc',
        'đóng tuyển mở lại đủ người huỷ ca quản lý ca danh sách ca',
    ),
    Entry(
        'candidates',
        EMPLOYER,
        'Ứng viên, mời và nhận người',
        'Trang Ứng viên xếp sinh viên theo mức phù hợp: lịch rảnh, kỹ năng, đánh giá, khoảng cách. Chọn ca ở '
        'đầu trang. Mời nhận ca từng người hoặc tích nhiều người rồi bấm Mời các ứng viên đã chọn (tối đa 20). '
        'Khung Đơn và lời mời để Chấp nhận hoặc Từ chối đơn, xử lý được nhiều đơn cùng lúc.',
        '/candidates',
        'Ứng viên',
        'ứng viên mời chấp nhận từ chối đơn tuyển người chọn người xếp hạng',
    ),
    Entry(
        'attendance',
        EMPLOYER,
        'Chấm công, xin nghỉ, huỷ ca',
        'Sau ca, bấm Xác nhận hoàn thành để chốt chấm công rồi đánh giá sinh viên. Sinh viên xin nghỉ thì bấm '
        'Duyệt nghỉ hoặc Từ chối nghỉ. Huỷ ca của sinh viên chỉ làm được trước giờ check-in và phải ghi lý do.',
        '/candidates',
        'Ứng viên',
        'chấm công xác nhận hoàn thành duyệt nghỉ xin nghỉ huỷ ca đánh giá sinh viên',
    ),
    Entry(
        'employer-charts',
        EMPLOYER,
        'Biểu đồ ở Tổng quan',
        'Trang Tổng quan có hai biểu đồ 8 tuần: Chỗ cần tuyển và chỗ đã có người, và phễu Từ đơn đến ca hoàn '
        'thành. Có ca trong ít nhất 2 tuần thì biểu đồ mới hiện.',
        '/dashboard',
        'Tổng quan',
        'biểu đồ thống kê báo cáo tổng quan tỷ lệ',
    ),
    # --- Admins ---------------------------------------------------------------------------------
    Entry(
        'admin-approve',
        ADMIN,
        'Duyệt doanh nghiệp',
        'Ở Điều hành, khung Việc cần làm cho biết số doanh nghiệp chờ duyệt; bấm ô Chờ duyệt để mở danh sách '
        'đã lọc. Sao chép mã số thuế, bấm Tra cứu thuế để mở tracuunnt.gdt.gov.vn và so tên. Khớp thì bấm '
        'Duyệt. Thu hồi duyệt chặn đăng ca mới. Sửa, khoá, xoá nằm trong nút ⋯; xoá luôn hỏi lại.',
        '/admin/users?role=EMPLOYER&approval=pending',
        'Doanh nghiệp chờ duyệt',
        'duyệt doanh nghiệp xác minh tra cứu thuế thu hồi khoá xoá tài khoản',
    ),
    Entry(
        'admin-simulated',
        ADMIN,
        'Tạo doanh nghiệp mô phỏng',
        'Vào Tài khoản, bấm Thêm tài khoản, chọn vai trò Doanh nghiệp rồi bật Doanh nghiệp mô phỏng (ô mã số '
        'thuế tự ẩn). Tài khoản được duyệt ngay. Sinh viên luôn thấy nhãn [Mô phỏng] và dòng cảnh báo ca không '
        'có thật.',
        '/admin/users',
        'Tài khoản',
        'mô phỏng demo tạo doanh nghiệp giả thêm tài khoản',
    ),
    Entry(
        'admin-config',
        ADMIN,
        'Gói, giao dịch, thông báo, cấu hình',
        'Gói đăng ca: thêm, sửa giá, số lượt, thời hạn, bật tắt bán. Giao dịch: xem và thu hồi gói đã mua. '
        'Thông báo: sửa mẫu tin, bật tắt kênh trong app, email, thông báo đẩy. Cấu hình: tên, logo, màu, trang '
        'chủ, SEO; mỗi thẻ có một nút Lưu thay đổi. Thẻ Trợ lý AI cho biết nhà cung cấp AI đang dùng.',
        '/admin/settings',
        'Cấu hình',
        'gói giao dịch thông báo cấu hình logo màu seo thanh toán thu hồi trợ lý ai',
    ),
    Entry(
        'admin-charts',
        ADMIN,
        'Biểu đồ Điều hành',
        'Điều hành có biểu đồ Tăng trưởng mỗi tuần và phễu Hiệu quả ghép ca trong 8 tuần, mặc định chỉ tính '
        'số liệu thật; bật Tính cả doanh nghiệp mô phỏng để xem cả dữ liệu demo.',
        '/admin',
        'Điều hành',
        'biểu đồ thống kê tăng trưởng phễu báo cáo số liệu',
    ),
]


def fold(value: str) -> str:
    """Lowercase without Vietnamese accents, so 'Đăng ký' and 'dang ky' match."""
    value = value.lower().replace('đ', 'd')
    return ''.join(ch for ch in unicodedata.normalize('NFD', value) if unicodedata.category(ch) != 'Mn')


STOPWORDS = {
    fold(word)
    for word in 'của cho với mình tôi em anh chị muốn được những nào có không bạn ơi là và thì sao gì rất '
    'đang về làm sao thế nào như này kia ạ nhé nha vậy cái một các'.split()
}


def tokens(value: str) -> list[str]:
    words = [word for word in re.findall(r'\w+', fold(value)) if len(word) > 1 and word not in STOPWORDS]
    # Vietnamese meaning lives in word pairs ("lich hoc", "dang ky"), so pairs count as terms too.
    return words + [a + '_' + b for a, b in zip(words, words[1:], strict=False)]


def _visible(entry: Entry, role: str) -> bool:
    return 'all' in entry.roles or role in entry.roles


class _Index:
    def __init__(self, entries: list[Entry]):
        self.entries = entries
        self.docs = [
            Counter(tokens(f'{e.title} {e.title} {e.keywords} {e.keywords} {e.text}')) for e in entries
        ]
        self.lengths = [sum(doc.values()) for doc in self.docs]
        self.average = sum(self.lengths) / len(self.lengths)
        frequency = Counter(term for doc in self.docs for term in doc)
        count = len(entries)
        self.idf = {term: math.log(1 + (count - n + 0.5) / (n + 0.5)) for term, n in frequency.items()}

    def score(self, index: int, query: list[str]) -> float:
        k1, b = 1.4, 0.7
        doc, length = self.docs[index], self.lengths[index]
        total = 0.0
        for term in set(query):
            hits = doc.get(term, 0)
            if hits:
                total += self.idf[term] * hits * (k1 + 1) / (hits + k1 * (1 - b + b * length / self.average))
        return total


_INDEX = _Index(ENTRIES)
MIN_SCORE = 1.2


def search(question: str, role: str, limit: int = 3) -> list[tuple[float, Entry]]:
    """Best entries for the question that this role may see, strongest first."""
    query = tokens(question)
    if not query:
        return []
    scored = [
        (_INDEX.score(index, query), entry) for index, entry in enumerate(ENTRIES) if _visible(entry, role)
    ]
    # Without accents, short words collide ("tả" and "ta", "vẫn" and "văn"), so one stray word is not
    # enough: at least a third of the question's words must appear in the entry.
    words = [term for term in set(query) if '_' not in term]
    needed = max(1, math.ceil(len(words) / 3))
    scored = [
        (score, entry)
        for score, entry in scored
        if score >= MIN_SCORE and sum(term in _INDEX.docs[ENTRIES.index(entry)] for term in words) >= needed
    ]
    scored.sort(key=lambda item: item[0], reverse=True)
    return scored[:limit]
