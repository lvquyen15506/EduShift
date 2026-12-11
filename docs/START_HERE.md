# EduShift — bắt đầu từ đâu

Tài liệu này là điểm bắt đầu duy nhất cho người phát triển, người vận hành VPS
và người tiếp nhận một máy chủ đã chạy EduShift. Đọc phần 1 trước, sau đó chọn
luồng local, VPS mới hoặc cập nhật VPS hiện có.

## 1. Mô hình hệ thống

EduShift gồm bốn service chính (`db`, `api`, `web`, `push-worker`); bản phát triển local trong `docker-compose.yml` có thêm service thứ năm là `mailpit`:

| Service | Vai trò | Local | Production |
| --- | --- | --- | --- |
| `db` | PostgreSQL (`postgres:15-alpine`), lưu toàn bộ tài khoản, ca, đơn ứng tuyển và cấu hình | cổng 5432 | volume `postgres_data`, không mở Internet |
| `api` | FastAPI, migration schema, xác thực, nghiệp vụ và `/api/*` | `:8000` | chỉ bind localhost, Nginx chuyển tiếp `api.edushift.site` |
| `web` | Next.js landing và ứng dụng web | `:3000` | chỉ bind localhost, Nginx chuyển tiếp domain chính |
| `push-worker` | gửi push qua Expo (và email thông báo khi policy bật) | chạy cùng Compose | chạy cùng Compose |
| `mailpit` | hộp thư thử nghiệm đọc OTP khi dev local | `:8025` | không dùng ở production |

Production dùng `deploy/compose.prod.yml` và SMTP thật, không bật Mailpit.

## 2. Seed data có dùng không?

Có, nhưng chỉ dùng cho **local/dev**. `backend/seed.py` được Compose local gọi
trước khi chạy Uvicorn. Script tạo hoặc cập nhật ba tài khoản demo, một doanh
nghiệp đã xác minh, sinh viên Mai Anh, hai ca mẫu và thông báo mẫu. Script có thể
chạy lặp lại; nó không phải migration và không được chạy trên cơ sở dữ liệu thật.

Tài khoản demo local:

| Vai trò | Đăng nhập | Mật khẩu |
| --- | --- | --- |
| Admin | `admin@edushift.vn` | `EduShift123!` |
| Doanh nghiệp | `employer@edushift.vn` | `EduShift123!` |
| Sinh viên | `sv001` | `EduShift123!` |

Không đưa các tài khoản này lên VPS. Production không gọi `seed.py`; API chạy
`python -m app.db_bootstrap` (Alembic) trước khi khởi động Uvicorn. Tạo admin production bằng
`python -m app.create_admin`, lệnh hỏi mật khẩu trực tiếp và không sửa tài
khoản đã có. Dữ liệu doanh nghiệp, sinh viên và ca thật vì thế được giữ nguyên.

## 3. Chạy local lần đầu

```bash
git clone <repo-url> edushift
cd edushift
cp .env.local.example .env    # mẫu local sẵn Mailpit (OTP) và PAYMENTS_MODE=mock
# hoặc: cp .env.example .env  # mẫu mặc định tắt thanh toán (PAYMENTS_MODE=disabled)
docker compose up -d --build
```

`docker-compose.yml` cấu hình sẵn PostgreSQL (`postgres/postgres`, db `edushift`), `JWT_SECRET` local và mặc định trỏ SMTP tới `mailpit:1025`. Mở:

- Web: `http://localhost:3000`
- API docs: `http://localhost:8000/docs`
- Mailpit/OTP: `http://localhost:8025`

Kiểm tra service:

```bash
docker compose ps
curl -fsS http://localhost:8000/api/health
docker compose logs --tail=100 api web
```

Nếu sửa `.env` (SMTP, Gemini hoặc payment), recreate service nhận biến mới:

```bash
docker compose up -d --build --force-recreate api push-worker
```

File `.env` không được commit. Không đặt Gemini key vào `NEXT_PUBLIC_*`.

## 4. Biến môi trường quan trọng

### Local

Để chạy local nhanh với hộp thư thử nghiệm Mailpit và thanh toán giả lập, chép `.env.local.example` thành `.env` ở thư mục gốc (`cp .env.local.example .env`). File này cấu hình sẵn các giá trị chỉ dùng cho máy phát triển: SMTP trỏ tới `mailpit:1025` (`SMTP_STARTTLS=false`, `SMTP_SSL=false`, tài khoản/mật khẩu rỗng, `SMTP_FROM=no-reply@edushift.local`) và `PAYMENTS_MODE=mock`.

`.env.example` ở thư mục gốc cũng liệt kê đầy đủ các biến cho môi trường phát triển (`DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `GEMINI_API_KEYS`, `GEMINI_MODEL`, `PAYMENTS_MODE`, `SMTP_*`), nhưng đặt `PAYMENTS_MODE=disabled`. Trong `docker-compose.yml`, database, `JWT_SECRET` và Mailpit có sẵn mặc định và `PAYMENTS_MODE` mặc định là `disabled`. Có thể chỉnh hoặc thêm vào `.env`:

```env
GEMINI_API_KEYS=key_from_google_ai_studio
GEMINI_MODEL=gemini-3.8-flash
PAYMENTS_MODE=mock
PAYMENT_WEBHOOK_SECRET=local-secret
```

(`GEMINI_API_KEY` đơn lẻ cũng được `docker-compose.yml` hỗ trợ.) Chat sẽ trả `mode: gemini` khi Gemini trả thành công. Nếu key thiếu, model
không còn được Google cung cấp, hết quota hoặc request lỗi, API trả `mode: local`
với dữ liệu công khai đã lập chỉ mục; đây là fallback có chủ đích.

### Production

Tạo `/opt/edushift/.env` từ `deploy/.env.example`, thay toàn bộ giá trị mẫu:

```env
POSTGRES_PASSWORD=<random>
DATABASE_URL=postgresql+psycopg://edushift:<same-password>@db:5432/edushift
JWT_SECRET=<random-long-secret>
IMAGE_TAG=latest
CORS_ORIGINS=https://edushift.site,https://www.edushift.site
GEMINI_API_KEY=<secret>
GEMINI_API_KEYS=
GEMINI_MODEL=gemini-3.8-flash
PAYMENTS_MODE=mock
PAYMENT_WEBHOOK_SECRET=<openssl rand -hex 32>
# Tùy chọn: API_WORKERS=2, PAYMENT_ORDERS_PER_HOUR=10, SENTRY_DSN=, BACKUP_RCLONE_REMOTE=
```

SMTP thật (`SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_STARTTLS`, `SMTP_SSL`) là bắt buộc cho OTP. `PAYMENTS_MODE=mock` là cổng thanh toán **giả lập**, không trừ tiền thật (`sandbox` là bí danh; đặt
`disabled` để tắt hẳn). `PAYMENT_WEBHOOK_SECRET` phải từ 32 ký tự, nếu ngắn hơn API từ chối khởi động.
Chỉ nghĩ đến cổng thật khi có provider, merchant, webhook HTTPS và kiểm thử đối soát; hiện chưa có. Danh sách
biến đầy đủ và việc cần làm trên VPS (cron backup, `migrate_avatars`, Sentry) nằm trong `deploy/README.md`.

## 5. VPS mới

1. Cài Docker Engine và Compose plugin; chỉ mở SSH, 80 và 443.
2. Tạo `/opt/edushift`, chép `deploy/compose.prod.yml`, `deploy/deploy.sh` và
   `.env` production vào đó; đặt `.env` là `chmod 600`.
3. Cấu hình DNS `edushift.site` và `api.edushift.site`, reverse proxy Nginx/
   aaPanel lần lượt đến `127.0.0.1:3000` và `127.0.0.1:8000`, rồi bật HTTPS.
4. Khởi động image:

```bash
cd /opt/edushift
docker compose --env-file .env -f compose.prod.yml pull
docker compose --env-file .env -f compose.prod.yml up -d --remove-orphans
```

5. Tạo admin đầu tiên:

```bash
docker compose --env-file .env -f compose.prod.yml exec api \
  python -m app.create_admin admin@edushift.site --username admin
```

6. Kiểm tra `https://api.edushift.site/api/health`, web, đăng nhập, OTP và
   tạo thử một ca sau khi admin xác minh doanh nghiệp.

## 6. Cập nhật VPS đã có dữ liệu — không reset database

Không chạy `docker compose down -v`, không xóa volume `postgres_data`, không
chạy `backend/seed.py` và không tạo database mới. Quy trình an toàn:

```bash
cd /opt/edushift
docker compose --env-file .env -f compose.prod.yml exec -T db \
  pg_dump -U edushift -d edushift -Fc > backup-before-update-$(date +%Y%m%d-%H%M).dump

# cập nhật compose.prod.yml và deploy.sh từ bản phát hành mới
docker compose --env-file .env -f compose.prod.yml config --quiet
docker compose --env-file .env -f compose.prod.yml pull
docker compose --env-file .env -f compose.prod.yml up -d --remove-orphans
```

API và `push-worker` chạy `python -m app.db_bootstrap` trước khi khởi động (dùng
PostgreSQL advisory lock để tránh chạy trùng). Với database cũ chưa có
`alembic_version`, bootstrap chạy tập câu lệnh legacy đóng băng một lần cuối,
đánh dấu `0001_baseline` (`alembic stamp 0001_baseline`) rồi `alembic upgrade head`;
với database mới hoặc đã được Alembic quản lý, bootstrap chạy `alembic upgrade head`. Revision hiện tại: `0001_baseline` → `0002_avatar_key` → `0003_payment_gateway_mock` (thêm cột cổng thanh toán, đổi trạng thái `SUCCESS` thành `SUCCEEDED`) → `0004_employer_tax_code` (mã số thuế doanh nghiệp) → `0005_simulated_employer` (doanh nghiệp mô phỏng). Sau bản phát hành có `0002`, chạy một lần `python -m app.scripts.migrate_avatars` (xem `deploy/README.md`).
Luôn backup trước khi cập nhật và xem log sau khi API healthy. Dữ liệu cũ
không bị seed hoặc ghi đè. Nếu triển khai qua GitHub Actions, merge vào `main`
sẽ publish image và script `deploy/deploy.sh` health check rồi rollback image
trước nếu service không khỏe. Rollback image không rollback dữ liệu database.

## 7. Kiểm tra sau triển khai

```bash
docker compose --env-file .env -f compose.prod.yml ps
docker compose --env-file .env -f compose.prod.yml logs --tail=100 api web push-worker
curl -fsS https://api.edushift.site/api/health
curl -I https://edushift.site/
```

Smoke test tối thiểu: trang landing, `/terms`, `/privacy`, đăng ký OTP, đăng nhập, admin xác minh
doanh nghiệp, đăng ca, sinh viên tìm ca/ứng tuyển, thông báo, chat, mobile gọi
được API HTTPS. Kiểm tra dung lượng disk, log rotation; backup chạy bằng cron `deploy/backup.sh` và
nên thử khôi phục định kỳ bằng `deploy/restore.sh`. Log API là JSON kèm `X-Request-ID`.

## 8. Mobile

Trong `mobile-app/.env` đặt:

```env
EXPO_PUBLIC_API_URL=https://api.edushift.site
```

Mobile dùng Expo SDK 58 (`npx expo install --fix` khi nâng SDK). Workflow mobile bỏ qua bước build EAS khi không có `EXPO_TOKEN`.

Điện thoại thật không dùng `localhost`; Android emulator local dùng
`http://10.0.2.2:8000`, iOS simulator dùng `http://localhost:8000`. Sau khi
đổi API URL phải build lại Expo/EAS.

## 9. Migration database cho người phát triển

Schema database được quản lý bằng **Alembic** (`backend/alembic.ini`, `backend/migrations/`).
**Quy tắc bắt buộc:** mọi thay đổi model trong `backend/app/models.py` phải đi kèm
một migration Alembic; không sửa schema bằng `Base.metadata.create_all()` hoặc
chỉnh tay database rồi bỏ qua migration. CI sẽ chạy `alembic check` sau `pytest`
để từ chối model lệch với migration.

Tạo và kiểm tra migration mới (chạy trong `backend/` với `DATABASE_URL` trỏ tới PostgreSQL dev):

```bash
cd backend
alembic upgrade head
alembic revision --autogenerate -m "mo_ta_ngan_gon"
# Mở file trong migrations/versions/ để rà soát kỹ (constraints, indexes, data backfill)
alembic upgrade head
alembic check
```

Lưu ý: migration gốc `0001_baseline` không hỗ trợ `downgrade` (ném
`NotImplementedError` có chủ đích); khi cần quay lại trạng thái trước baseline trên
production, khôi phục từ bản backup `pg_dump`.

## 10. Quản lý thư viện (dependency)

- Backend: khai báo thư viện cấp cao trong `backend/requirements.in`; `backend/requirements.txt`
  là bản **ghim đầy đủ** được sinh tự động, không sửa tay. Sau khi đổi `requirements.in`:

  ```bash
  cd backend
  docker run --rm -v "$PWD:/w" -w /w python:3.11-slim sh -c "pip install -q pip-tools && pip-compile --strip-extras --no-header -o requirements.txt requirements.in"
  ```

  `bcrypt` được giữ ở 4.0.x có chủ đích (tương thích passlib). JWT dùng `PyJWT`.
- Web/mobile: `package-lock.json` là nguồn ghim phiên bản; dùng `npm ci` khi cài.
- Dependabot (`.github/dependabot.yml`) mở PR cập nhật hằng tuần cho pip, npm và GitHub Actions.
  Gói Expo SDK nâng bằng `npx expo install --fix`, không merge PR major của Expo riêng lẻ.
  Dependabot bỏ qua major TypeScript 7, ESLint 10, `eslint-config-expo` và `@types/node` vì công cụ chưa tương thích; GitHub Actions dùng bản major chạy Node 24. `npm audit` của web và mobile hiện 0 lỗ hổng.

## 11. Các lệnh kiểm thử trước khi phát hành

```bash
cd backend && python -m pytest -q          # 89 test (CI chạy thêm ruff và alembic check)
cd ../web-app && npm run lint && npm run build
cd ../web-app && npm run test:e2e         # Playwright, 17 test, cần stack đầy đủ (CI có job web-e2e)
cd ../mobile-app && npm run lint && npm run typecheck
```

Bộ load test Locust nằm trong `loadtest/` (xem `loadtest/README.md`); không chạy vào production khi chưa được chủ dự án đồng ý.

Nếu test dùng database riêng, không trỏ test vào PostgreSQL production. Đọc
`deploy/README.md`, `docs/API.md` và `plan10-10.md` khi cần chi tiết vận hành,
API hoặc trạng thái phase.
