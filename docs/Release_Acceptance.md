# EduShift — checklist nghiệm thu phát hành

Cập nhật: 2026-12-07. Nhánh triển khai: `dev`. Chỉ merge vào `main` sau khi các mục bắt buộc bên dưới đạt trên môi trường phát hành. Alembic head hiện tại: `0005_simulated_employer`.

## 1. Đã làm và cách kiểm chứng

### Kiểm thử tự động

- **Backend**: 156 test pytest trên PostgreSQL (con số do người rà soát chạy lại; CI chạy kèm `ruff check`, `ruff format --check` và `alembic check`).
- **Web E2E (Playwright, `web-app/e2e`)**: 29 test. Cách đếm: đếm số lần gọi `test(` trong các file spec (`smoke.spec.ts` 6, `flows/auth-and-otp.spec.ts` 4, `flows/admin.spec.ts` 2, `flows/shift-lifecycle.spec.ts` 2, `flows/employer-quota.spec.ts` 1, `flows/mock-payment.spec.ts` 1, `flows/profile-avatar.spec.ts` 1, `flows/student-applications.spec.ts` 2, `flows/employer-manage.spec.ts` 3, `flows/bulk-posting.spec.ts` 2, `flows/bulk-hiring.spec.ts` 3, `flows/overnight-display.spec.ts` 2); không có `test.skip`/`test.fixme`. Job `web-e2e` trong `.github/workflows/ci-cd.yml` chạy `npm run test:e2e`.
- **Web**: `lint`, `format:check`, `tsc`, `build` chạy trong CI. **Mobile**: `typecheck`, `lint`, `expo-doctor`; `npm audit` 0 lỗ hổng.

### Hạng mục đã hoàn thành trong mã nguồn

| Hạng mục | Nội dung | Cách kiểm chứng |
| --- | --- | --- |
| Vòng đời ca trên web và mobile | "Ca của tôi", nhận/từ chối lời mời, rút đơn, xin nghỉ và duyệt nghỉ, huỷ ca, check-in/out, đánh giá; tìm/lọc ca; sửa ca; lịch sử mua gói; đổi mật khẩu | `backend/tests/test_contract_shifts_applications.py`; E2E `student-applications`, `employer-manage`, `shift-lifecycle`. Mobile chưa thử trên máy thật |
| Tuyển hàng loạt | Đăng một ca cho nhiều ngày (mỗi ngày 1 lượt), ca qua đêm, nhận/từ chối/mời nhiều người, chặn nhận ca trùng giờ | `backend/tests/test_bulk_hiring.py`; E2E `bulk-posting`, `bulk-hiring`, `overnight-display` |
| Cổng thanh toán giả lập | `PAYMENTS_MODE=mock` (`sandbox` là bí danh, `disabled` tắt hẳn); adapter `backend/app/services/payments`; trang `/checkout/[id]` có banner "không trừ tiền" và đơn hết hạn sau 15 phút; trạng thái `PENDING`/`SUCCEEDED`/`FAILED`/`CANCELLED`/`EXPIRED`; callback ký HMAC, idempotent; giới hạn `PAYMENT_ORDERS_PER_HOUR` (mặc định 10); admin xem và thu hồi gói tại `/admin/payments`; migration `0003_payment_gateway_mock` (đổi `SUCCESS` cũ thành `SUCCEEDED`) | Test backend; E2E `flows/mock-payment.spec.ts`; `alembic check` |
| Pháp lý và dữ liệu cá nhân | Trang `/terms`, `/privacy` (theo Luật 91/2025/QH15 và Nghị định 356/2025/NĐ-CP, hiệu lực 11/12/2026); ô đồng ý khi đăng ký; `GET /api/me/export` (giới hạn 3 lần/giờ); `DELETE /api/me` (ẩn danh hoá, giữ bản ghi đối soát); email hỗ trợ `NEXT_PUBLIC_SUPPORT_EMAIL` | `backend/tests/test_account_data.py`; mô tả trong `docs/API.md` |
| Thương hiệu và SEO | favicon, ảnh OG/Twitter, `sitemap`, `robots`; hướng dẫn chuyển hướng www tại `deploy/nginx-www-redirect.md` | Build web; xem tài liệu |
| Vận hành | Log JSON một dòng mỗi request kèm `X-Request-ID`; Sentry tùy chọn (`SENTRY_DSN`); workflow `uptime.yml` (15 phút, mở issue nhãn `uptime`); `deploy/backup.sh` + `deploy/restore.sh` (giữ 7 bản ngày, 4 bản tuần, `rclone` tùy chọn); checklist VPS trong `deploy/README.md` | Đọc script và workflow; chưa chạy trên VPS thật |
| Hiệu năng | Bộ load test Locust trong `loadtest/`. Đã sửa deadlock kết nối DB khi chịu tải (`get_db` bất đồng bộ, dependency xác thực nhả transaction trước endpoint); pool cấu hình được (`DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `DB_POOL_TIMEOUT`); production chạy `API_WORKERS=2`; cache công khai `PUBLIC_CACHE_SECONDS` (mặc định 10 giây) | Test backend; kết quả đo xem mục 3 |
| Mobile | Expo SDK 58; đồng ý điều khoản, xuất/xoá dữ liệu cá nhân, liên kết pháp lý; workflow mobile bỏ qua bước build EAS khi không có `EXPO_TOKEN` (ví dụ PR Dependabot/fork) | `typecheck`, `lint`, `expo-doctor`, `npm audit` |
| CI và phụ thuộc | GitHub Actions nâng lên bản major chạy Node 24; `dependabot.yml` bỏ qua major TypeScript 7, ESLint 10, `eslint-config-expo`, `@types/node` do công cụ chưa tương thích; thư viện backend ghim trong `requirements.txt`, dùng PyJWT | Workflow CI xanh |

## 2. Cổng kiểm tra trước khi merge `main`

1. `dev` có CI API, web (gồm `web-e2e`) xanh; workflow mobile xanh ở commit chứa thay đổi mobile mới nhất.
2. Chạy lại toàn bộ test API (156), E2E (29), web lint/build, mobile typecheck/lint/Expo Doctor trên commit phát hành.
3. Thử tay luồng doanh nghiệp đăng ca → sinh viên nhận thông báo → ứng tuyển/nhận ca → lịch tự cập nhật → chấm công → hai phía đánh giá trên bản cài thật.
4. Rà quyền truy cập: doanh nghiệp không đọc được thời khóa biểu hoặc tọa độ chính xác của sinh viên; sinh viên không sửa được ca và đơn của người khác.
5. Kiểm tra giao diện ở 390px, 768px và 1280px; so sánh với Figma, ghi sai khác cần sửa.
6. Chạy load test (mục 3) trên môi trường giống production và ghi kết quả.
7. Xác nhận build APK/IPA/TestFlight cài và mở được trên thiết bị thật; xác nhận push foreground/background.
8. Sau khi đạt, mở PR `dev` → `main`; merge sẽ publish image GHCR và triển khai lên VPS. Migration `0003` tự chạy khi API khởi động; backup trước khi deploy (`deploy.sh` tự `pg_dump`).

## 3. Kết quả load test

Đo ngày 2026-12-07 trên stack giống production (image prod, `compose.prod.yml`, API giới hạn 2 vCPU/512 MB, 2 worker; DB 1 vCPU/384 MB; web 1 vCPU). Locust phân tán (1 master + 4 worker), kịch bản 50% khách, 40% sinh viên, 10% nhà tuyển dụng; dữ liệu 300 sinh viên, 30 nhà tuyển dụng, 300 ca. Ramp 5 người/giây lên 1000, chạy 7 phút.

| Người dùng đồng thời | Throughput | p50 | p95 | Lỗi |
|---|---|---|---|---|
| 150 | 34 req/s | 15 ms | 400 ms | 0% |
| 300 | 71 req/s | 22 ms | 460 ms | ~0,3% |
| 450 | 75 req/s | 150 ms | 2,6 s | ~5% |
| 1000 (bão hoà) | ~120 req/s | 3,5 s | 11 s | ~4,4% |

Kết luận: với 2 vCPU, hệ thống phục vụ tốt khoảng **300 người dùng thao tác liên tục** (mỗi người 1 request mỗi 2–6 giây; tương đương vài nghìn người dùng thực tế online). Với 1000 người thao tác liên tục, API bão hoà CPU: không sập, nhưng p95 khoảng 11 giây và khoảng 4% request bị reset.

Lỗi tìm ra và đã sửa trong đợt này:
- **API treo vĩnh viễn khi tải cao (nghiêm trọng).** Connection DB bị giữ ở trạng thái "idle in transaction" và pool cạn. Nguyên nhân: dependency xác thực giữ transaction trong lúc request chờ thread, cộng với cleanup của `get_db` bị huỷ khi client ngắt kết nối. Đã sửa (`get_db` async, dependency trả connection về pool) và có test hồi quy.
- **N+1 query** ở `/api/shifts` và `/api/student/applications`: eager-load employer/shift. Applications tăng từ 43 lên 125 req/s.
- **Cache 10 giây cho dữ liệu công khai** (`/api/public/*`, `/api/plans`), tự xoá khi có commit liên quan. Có thêm 2 worker uvicorn và pool cấu hình được.

Giới hạn còn lại (khuyến nghị cho lần sau):
- `/api/shifts` của sinh viên trả toàn bộ ca OPEN, không phân trang (300 ca tương đương 141 KB, khoảng 23 req/s). Nên thêm phân trang ở API và client khi số ca tăng.
- Employer dashboard và `/api/candidates` chấm điểm toàn bộ sinh viên mỗi lần gọi (khoảng 40 req/s với 300 sinh viên), nên tăng tuyến tính theo số sinh viên.
- Login dùng bcrypt (~250 ms CPU mỗi lần): đây là chủ đích bảo mật, nhưng một đợt đăng nhập dồn dập sẽ chiếm CPU.
- Số đo trang web ở cột Locust (luôn khoảng 2,5 s) là sai số của công cụ: đo trực tiếp bằng curl chỉ khoảng 25 ms.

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
