# EduShift

EduShift gồm web Next.js, ứng dụng sinh viên Expo và API FastAPI.

## Bắt đầu từ đâu

Đọc [docs/START_HERE.md](docs/START_HERE.md) trước khi chạy local hoặc triển
khai. Tài liệu giải thích cấu trúc service, seed data, biến môi trường, mobile,
VPS mới và cách cập nhật VPS đã có dữ liệu mà không reset database.

Hướng dẫn sử dụng theo vai trò nằm ở [docs/USER_GUIDE.md](docs/USER_GUIDE.md).
Sổ tay kỹ thuật, API, RAG, kiểm thử và phát hành nằm ở
[docs/PROJECT_GUIDE.md](docs/PROJECT_GUIDE.md).

## Làm việc với Git

Phát triển trên `dev`. Tạo pull request từ `dev` vào `main` để phát hành.
Workflow CI kiểm tra API và web trên mỗi push lên `dev`/`main` và mỗi pull request vào `main`.
Sau khi merge vào `main` và CI đạt, workflow đẩy hai image lên GHCR:

- `ghcr.io/lvquyen15506/edushift-api:latest`
- `ghcr.io/lvquyen15506/edushift-web:latest`

Mỗi image cũng có tag `sha-<commit>` để có thể triển khai hoặc quay lại bản cụ thể.
VPS production dùng [hướng dẫn triển khai](deploy/README.md). Sau khi merge vào
`main`, workflow triển khai image đã qua kiểm tra lên VPS qua SSH.
Service `push-worker` gửi thông báo đã lưu qua Expo Push Service; VPS cần
truy cập ra `exp.host:443`.

## Chạy phát triển

Sao chép `.env.example` thành `.env` ở thư mục gốc repo (tùy chọn sửa khi muốn đổi SMTP, Gemini hoặc chế độ thanh toán giả lập; không commit `.env`):

```bash
cp .env.example .env
# hoặc bản local có sẵn Mailpit và thanh toán giả lập:
# cp .env.local.example .env
docker compose up -d --build
```

`docker-compose.yml` khởi động 5 service: `db` (PostgreSQL, cổng `5432`), `api` (`:8000`), `web` (`:3000`), `push-worker` và `mailpit` (`:8025`). Web: http://localhost:3000; tài liệu API: http://localhost:8000/docs; hộp thư thử nghiệm: http://localhost:8025.

File `.env.example` khai báo sẵn cấu hình mẫu cho phát triển local (`DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `GEMINI_API_KEYS`, `GEMINI_MODEL`, `PAYMENTS_MODE=disabled`, `NEXT_PUBLIC_SUPPORT_EMAIL`, `SMTP_HOST=mailpit`, `SMTP_PORT=1025`, `SMTP_FROM=no-reply@edushift.local`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_STARTTLS=false`, `SMTP_SSL=false`). Riêng trong `docker-compose.yml`, `db` và `api` dùng sẵn `DATABASE_URL` (`postgresql+psycopg://postgres:postgres@db:5432/edushift`) và `JWT_SECRET` cục bộ để chạy ngay không cần chỉnh.

Đăng ký sinh viên hoặc doanh nghiệp yêu cầu mã OTP gửi tới email. Mã có hiệu lực
10 phút, tối đa 5 lần nhập sai, và có thể gửi lại sau 60 giây. Doanh nghiệp vẫn
cần quản trị viên duyệt trước khi đăng ca. Trang đăng nhập có liên kết “Quên mật
khẩu?” để đặt lại mật khẩu bằng OTP. Mailpit chỉ nhận thư trong môi trường phát
triển; không chuyển thư ra email thật.

Mặc định local gửi OTP vào Mailpit, xem thư tại http://localhost:8025. Nếu muốn
thử gửi email thật từ máy local, sửa các biến `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`,
`SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_STARTTLS` và `SMTP_SSL` trong `.env` ở
thư mục gốc repo (cùng cấp với `docker-compose.yml`). File này đã được Git bỏ qua.
Chạy `docker compose up -d --build --force-recreate api push-worker` để các container
nhận cấu hình mới. Đừng sao chép `.env` của VPS về máy local.

Khi triển khai thật, cấu hình `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`,
`SMTP_USERNAME`, `SMTP_PASSWORD` và `SMTP_STARTTLS` hoặc `SMTP_SSL` trên API,
cùng `JWT_SECRET` riêng. Không dùng Mailpit làm SMTP sản xuất.

Build mobile và cấu hình EAS được mô tả trong [mobile-app/README.md](mobile-app/README.md).

### Migration database (Alembic)

Mọi thay đổi model trong `backend/app/models.py` **bắt buộc** phải có migration Alembic tương ứng (CI kiểm tra bằng `alembic check`). Quy trình phát triển trong `backend/`:

```bash
alembic upgrade head
alembic revision --autogenerate -m "mo_ta_thay_doi"
alembic upgrade head
alembic check
```

Khi container API khởi động, `python -m app.db_bootstrap` tự đồng bộ schema (hỗ trợ cả DB trống, DB legacy trước Alembic và DB đã có `alembic_version`). Revision gốc `0001_baseline` không hỗ trợ `alembic downgrade` (`NotImplementedError`).

## Gói đăng ca và thanh toán

Doanh nghiệp đã được duyệt có 5 lượt đăng ca Free tổng cộng. Ca tạo thành công mới
trừ lượt; lượt đã dùng không được hoàn khi đóng hoặc xóa ca. `GET /api/employer/plan`
trả gói hiện tại, lượt đã dùng/còn lại và hạn dùng. `GET /api/plans` trả các gói
đang bán; admin quản lý gói tại `/admin/plans` và API `/api/admin/plans`. Gói đã
mua giữ giá, hạn mức và thời hạn tại lúc tạo đơn.

`PAYMENTS_MODE` mặc định là `disabled` (`.env.example`); `.env.local.example` và
`deploy/.env.example` đặt `mock`. Chế độ `mock` là cổng thanh toán **giả lập**, không
trừ tiền thật (`sandbox` vẫn được chấp nhận như bí danh). Để thử luồng mua trên máy
local, đặt `PAYMENTS_MODE=mock` trong `.env` của Docker Compose rồi khởi động lại API.
Trang `/checkout/<payment-id>` có banner "Thanh toán thử nghiệm – không trừ tiền", đơn
hết hạn sau 15 phút và cho mô phỏng thành công, thất bại hoặc hủy. Trạng thái giao dịch:
`PENDING` → `SUCCEEDED` / `FAILED` / `CANCELLED` / `EXPIRED`. Callback
`POST /api/payments/webhook` cần header `x-edushift-signature` là HMAC-SHA256 của
nguyên body với `PAYMENT_WEBHOOK_SECRET` (từ 32 ký tự; production nên đặt). Chỉ
callback thành công hợp lệ mới kích hoạt gói; gửi lại cùng sự kiện không cộng thêm lượt.
Mỗi doanh nghiệp tạo tối đa `PAYMENT_ORDERS_PER_HOUR` (mặc định 10) đơn mỗi giờ. Admin
xem giao dịch và thu hồi gói tại `/admin/payments`. Chưa có cổng thanh toán thật.

Các API mới: `GET /api/public/shifts`, `GET /api/employer/plan`,
`GET /api/plans`, `GET /api/payments/config`, `POST /api/employer/checkout`,
`GET /api/employer/payments`, `GET /api/employer/payments/{id}`,
`POST /api/payments/mock/{id}/complete`, `POST /api/payments/webhook`,
`/api/admin/payments`, `GET /api/me/export`, `DELETE /api/me`,
`/api/admin/plans`, `/api/admin/users` và `/api/admin/notification-policies`.
Chi tiết payload và quyền truy cập có tại `/docs` của API.

Trang `/pricing`, `/support`, `/terms` và `/privacy` mở công khai. Điều khoản và
chính sách quyền riêng tư (theo Luật 91/2025/QH15 và Nghị định 356/2025/NĐ-CP) có hiệu lực từ 11/12/2026; email
hỗ trợ lấy từ `NEXT_PUBLIC_SUPPORT_EMAIL` lúc build image web (mặc định
`support@edushift.site`; CI dùng biến repo `SUPPORT_EMAIL`). Người dùng có thể tự tải dữ liệu
(`GET /api/me/export`) và xoá tài khoản (`DELETE /api/me`). Trước khi mở thanh
toán thật cần chọn nhà cung cấp, tài khoản merchant, khóa và webhook HTTPS,
đồng thời để luật sư duyệt nội dung pháp lý.

### Cấu hình Gemini cho chat

Trong `.env` ở **thư mục gốc repo** (tạo từ `.env.example`, cùng cấp với `docker-compose.yml`, không đặt trong `src`), điền `GEMINI_API_KEYS` (hoặc `GEMINI_API_KEY`) và `GEMINI_MODEL`:

```env
GEMINI_API_KEYS=key_one,key_two
# Hoặc dùng một key đơn lẻ:
# GEMINI_API_KEY=your_key_from_google_ai_studio
GEMINI_MODEL=gemini-3.8-flash
```

Lấy key tại [Google AI Studio](https://aistudio.google.com/app/apikey). Sau khi lưu, chạy `docker compose up -d --force-recreate api` để container API nhận biến môi trường mới. Không đặt key vào `NEXT_PUBLIC_*` hoặc commit file `.env`. Khi chưa cấu hình key hoặc Gemini tạm lỗi, chat dùng câu trả lời từ dữ liệu công khai có sẵn.
