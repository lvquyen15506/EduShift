# EduShift — checklist nghiệm thu phát hành

Cập nhật: 2026-12-07. Nhánh triển khai: `dev`. Chỉ merge vào `main` sau khi các mục bắt buộc bên dưới đạt trên môi trường phát hành. Alembic head hiện tại: `0003_payment_gateway_mock`.

## 1. Đã làm và cách kiểm chứng

### Kiểm thử tự động

- **Backend**: 89 test pytest trên PostgreSQL (con số do người rà soát chạy lại; CI chạy kèm `ruff check`, `ruff format --check` và `alembic check`).
- **Web E2E (Playwright, `web-app/e2e`)**: 17 test. Cách đếm: đếm số lần gọi `test(` trong các file spec (`smoke.spec.ts` 6, `flows/auth-and-otp.spec.ts` 4, `flows/admin.spec.ts` 2, `flows/shift-lifecycle.spec.ts` 2, `flows/employer-quota.spec.ts` 1, `flows/mock-payment.spec.ts` 1, `flows/profile-avatar.spec.ts` 1); không có `test.skip`/`test.fixme`. Job `web-e2e` trong `.github/workflows/ci-cd.yml` chạy `npm run test:e2e`.
- **Web**: `lint`, `format:check`, `tsc`, `build` chạy trong CI. **Mobile**: `typecheck`, `lint`, `expo-doctor`; `npm audit` 0 lỗ hổng.

### Hạng mục đã hoàn thành trong mã nguồn

| Hạng mục | Nội dung | Cách kiểm chứng |
| --- | --- | --- |
| Cổng thanh toán giả lập | `PAYMENTS_MODE=mock` (`sandbox` là bí danh, `disabled` tắt hẳn); adapter `backend/app/services/payments`; trang `/checkout/[id]` có banner "không trừ tiền" và đơn hết hạn sau 15 phút; trạng thái `PENDING`/`SUCCEEDED`/`FAILED`/`CANCELLED`/`EXPIRED`; callback ký HMAC, idempotent; giới hạn `PAYMENT_ORDERS_PER_HOUR` (mặc định 10); admin xem và thu hồi gói tại `/admin/payments`; migration `0003_payment_gateway_mock` (đổi `SUCCESS` cũ thành `SUCCEEDED`) | Test backend; E2E `flows/mock-payment.spec.ts`; `alembic check` |
| Pháp lý và dữ liệu cá nhân | Trang `/terms`, `/privacy` (theo Nghị định 13/2023/NĐ-CP, hiệu lực 07/12/2026); ô đồng ý khi đăng ký; `GET /api/me/export` (giới hạn 3 lần/giờ); `DELETE /api/me` (ẩn danh hoá, giữ bản ghi đối soát); email hỗ trợ `NEXT_PUBLIC_SUPPORT_EMAIL` | `backend/tests/test_account_data.py`; mô tả trong `docs/API.md` |
| Thương hiệu và SEO | favicon, ảnh OG/Twitter, `sitemap`, `robots`; hướng dẫn chuyển hướng www tại `deploy/nginx-www-redirect.md` | Build web; xem tài liệu |
| Vận hành | Log JSON một dòng mỗi request kèm `X-Request-ID`; Sentry tùy chọn (`SENTRY_DSN`); workflow `uptime.yml` (15 phút, mở issue nhãn `uptime`); `deploy/backup.sh` + `deploy/restore.sh` (giữ 7 bản ngày, 4 bản tuần, `rclone` tùy chọn); checklist VPS trong `deploy/README.md` | Đọc script và workflow; chưa chạy trên VPS thật |
| Hiệu năng | Bộ load test Locust trong `loadtest/`. Đã sửa deadlock kết nối DB khi chịu tải (`get_db` bất đồng bộ, dependency xác thực nhả transaction trước endpoint); pool cấu hình được (`DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `DB_POOL_TIMEOUT`); production chạy `API_WORKERS=2`; cache công khai `PUBLIC_CACHE_SECONDS` (mặc định 10 giây) | Test backend; kết quả đo xem mục 3 |
| Mobile | Expo SDK 58; đồng ý điều khoản, xuất/xoá dữ liệu cá nhân, liên kết pháp lý; workflow mobile bỏ qua bước build EAS khi không có `EXPO_TOKEN` (ví dụ PR Dependabot/fork) | `typecheck`, `lint`, `expo-doctor`, `npm audit` |
| CI và phụ thuộc | GitHub Actions nâng lên bản major chạy Node 24; `dependabot.yml` bỏ qua major TypeScript 7, ESLint 10, `eslint-config-expo`, `@types/node` do công cụ chưa tương thích; thư viện backend ghim trong `requirements.txt`, dùng PyJWT | Workflow CI xanh |

## 2. Cổng kiểm tra trước khi merge `main`

1. `dev` có CI API, web (gồm `web-e2e`) xanh; workflow mobile xanh ở commit chứa thay đổi mobile mới nhất.
2. Chạy lại toàn bộ test API (89), E2E (17), web lint/build, mobile typecheck/lint/Expo Doctor trên commit phát hành.
3. Thử tay luồng doanh nghiệp đăng ca → sinh viên nhận thông báo → ứng tuyển/nhận ca → lịch tự cập nhật → chấm công → hai phía đánh giá trên bản cài thật.
4. Rà quyền truy cập: doanh nghiệp không đọc được thời khóa biểu hoặc tọa độ chính xác của sinh viên; sinh viên không sửa được ca và đơn của người khác.
5. Kiểm tra giao diện ở 390px, 768px và 1280px; so sánh với Figma, ghi sai khác cần sửa.
6. Chạy load test (mục 3) trên môi trường giống production và ghi kết quả.
7. Xác nhận build APK/IPA/TestFlight cài và mở được trên thiết bị thật; xác nhận push foreground/background.
8. Sau khi đạt, mở PR `dev` → `main`; merge sẽ publish image GHCR và triển khai lên VPS. Migration `0003` tự chạy khi API khởi động; backup trước khi deploy (`deploy.sh` tự `pg_dump`).

## 3. Kết quả load test

TODO: người rà soát điền số liệu đo thực tế (cấu hình máy, số người dùng đồng thời, p95, tỉ lệ lỗi) theo hướng dẫn trong `loadtest/README.md`. Mục tiêu đặt ra trong tài liệu đó: p95 < 800 ms cho thao tác đọc, tỉ lệ lỗi < 1%. Chưa có số liệu nào được ghi ở đây.

## 4. Việc chủ dự án cần làm

### Trên VPS (`/opt/edushift/.env`, rồi `docker compose --env-file .env -f compose.prod.yml up -d`)

- [ ] `PAYMENTS_MODE=mock` (hoặc `disabled` để tắt thanh toán hẳn).
- [ ] `PAYMENT_WEBHOOK_SECRET=<openssl rand -hex 32>` (từ 32 ký tự; nếu đặt ngắn hơn API từ chối khởi động; để trống thì khoá suy ra từ `JWT_SECRET`).
- [ ] Tùy chọn: `API_WORKERS` (mặc định 2), `PAYMENT_ORDERS_PER_HOUR`, `DB_POOL_SIZE`/`DB_MAX_OVERFLOW`, `SENTRY_DSN`, `LOG_LEVEL`.
- [ ] Cài cron backup `30 2 * * * /bin/bash /opt/edushift/backup.sh` và chạy thử một lần; tùy chọn cấu hình `rclone` + `BACKUP_RCLONE_REMOTE`; thử khôi phục bằng `restore.sh` trên máy khác.
- [ ] Chạy một lần `python -m app.scripts.migrate_avatars` (xem `deploy/README.md`).
- [ ] Cấu hình chuyển hướng `www.edushift.site` → `edushift.site` theo `deploy/nginx-www-redirect.md` (cần DNS và chứng chỉ SSL phủ cả `www`).
- [ ] Bật thông báo email cho issue nhãn `uptime` trên GitHub.

### Pháp lý, hỗ trợ

- [ ] Hộp thư hỗ trợ thật; đặt biến repo GitHub `SUPPORT_EMAIL` (hoặc `NEXT_PUBLIC_SUPPORT_EMAIL` khi build) rồi build lại image web.
- [ ] Điền thông tin pháp nhân vận hành (tên, mã số thuế, địa chỉ, người đại diện) vào `/terms`, `/privacy`.
- [ ] Luật sư rà soát Điều khoản và Chính sách quyền riêng tư trước khi mở thanh toán thật.

### Mobile và cửa hàng ứng dụng

- [ ] Expo account/project, `EXPO_PROJECT_ID` và `EXPO_TOKEN` trong GitHub Actions (không gửi token qua chat); build EAS Android/iOS.
- [ ] Apple Developer account, signing, App Store Connect/TestFlight; ít nhất một thiết bị Android và một iPhone để thử.
- [ ] Hồ sơ đăng ký cửa hàng (App Store, Google Play): mô tả, ảnh chụp màn hình, URL chính sách quyền riêng tư và hỗ trợ.
- [ ] Quyền xem file Figma chuẩn nếu yêu cầu khớp 100% giao diện còn áp dụng.

### Thanh toán thật (chưa làm)

Hệ thống chỉ có cổng giả lập, không trừ tiền thật. Muốn thu tiền thật cần chọn nhà cung cấp, tài khoản merchant, khóa và webhook HTTPS, viết provider mới cho adapter `backend/app/services/payments` và kiểm thử đối soát.
