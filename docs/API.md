# EduShift API

Base URL: `http://localhost:8000` · OpenAPI: `/docs` · ReDoc: `/redoc`.

## Xác thực

`POST /api/auth/register` gửi mã OTP 6 số qua email (`role` là `STUDENT` hoặc `EMPLOYER`); `POST /api/auth/register/verify` xác minh OTP, tạo tài khoản và cấp phiên đăng nhập. `POST /api/auth/login` nhận `identifier` (email hoặc username), `password` và tùy chọn `client` (`"web"` mặc định hoặc `"mobile"`). Gửi access token qua header `Authorization: Bearer <token>`.

- **Access token & Refresh token**:
  - **Access token** là JWT ngắn hạn (`ACCESS_TOKEN_MINUTES`, mặc định `30` phút; claim gồm `sub`, `role`, `tv`, `exp`, `type='access'`), trả kèm `expires_in` (giây).
  - **Refresh token** là chuỗi ngẫu nhiên (`REFRESH_TOKEN_DAYS`, mặc định `30` ngày), chỉ lưu dưới dạng hash SHA-256 trong bảng `refresh_tokens`.
  - **Web** (`client` mặc định `"web"`): nhận refresh token **chỉ qua cookie** `edushift_refresh` (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Secure` khi `APP_ENV=production`) và không có `refresh_token` trong JSON. CORS bật `allow_credentials=True` (development mặc định `http://localhost:3000,http://127.0.0.1:3000` khi `CORS_ORIGINS` chưa đặt).
  - **Mobile** (`client: "mobile"`): nhận `refresh_token` trực tiếp trong JSON body (không đặt cookie).
- **Xoay vòng & thu hồi phiên**:
  - `POST /api/auth/refresh` đọc refresh token từ cookie `edushift_refresh` hoặc JSON body `{"refresh_token": "..."}`, xoay vòng sang token mới cùng family và trả `access_token`, `token_type`, `expires_in` (kèm `refresh_token` mới nếu gửi qua body, hoặc cập nhật cookie nếu gửi qua cookie). Token đã xoay vòng trong vòng 60 giây vẫn được cấp token mới (hỗ trợ nhiều tab song song); dùng lại token cũ quá 60 giây sẽ thu hồi toàn bộ family và trả `401` (`Phiên đăng nhập đã hết hạn`).
  - `POST /api/auth/logout` thu hồi refresh token hiện tại (cookie hoặc body), xóa cookie và trả `204` (không cần access token).
  - `POST /api/auth/logout-all` tăng `users.token_version`, thu hồi toàn bộ refresh token của tài khoản, xóa cookie và trả `204`. `token_version` cũng tự tăng khi đặt lại mật khẩu, đổi mật khẩu, hoặc khi admin khóa/vô hiệu hóa/đổi vai trò/xóa mềm tài khoản; mọi access token có `tv` cũ bị từ chối với `401`.
- **Quy tắc mật khẩu mới** (áp dụng cho đăng ký, đặt lại mật khẩu và admin tạo tài khoản): tối thiểu 8 ký tự, gồm cả chữ cái và chữ số (`Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số`). Đăng nhập vẫn chấp nhận mật khẩu cũ.
- **Giới hạn thử sai / chống brute-force (`429`)**: `POST /api/auth/login` khóa tạm thời 15 phút (`Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.`) khi sai ≥ 5 lần cho cùng `identifier` hoặc ≥ 30 lần từ cùng IP trong cửa sổ 15 phút (mặc định cấu hình qua `LOGIN_MAX_FAILS`, `LOGIN_MAX_FAILS_PER_IP`, `LOGIN_LOCK_MINUTES`); đăng nhập thành công xóa lịch sử đếm của `identifier`. `POST /api/auth/password-reset/request` và các endpoint OTP cũng áp dụng giới hạn `429` tương ứng (và giữ khóa 5 lần sai mã OTP) mà không tiết lộ tài khoản có tồn tại hay không.

Tài khoản seed local: `admin@edushift.vn / EduShift123!`, `employer@edushift.vn / EduShift123!`, `sv001 / EduShift123!`.

## Danh sách Endpoints (81 routes trong `backend/app/routers/`)

### Hệ thống, Xác thực & Hồ sơ

| Method | Path | Quyền yêu cầu | Mô tả |
|---|---|---|---|
| GET | `/api/health` | Không | Kiểm tra trạng thái API |
| POST | `/api/auth/register` | Không | Gửi mã OTP đăng ký qua email (`STUDENT` hoặc `EMPLOYER`) |
| POST | `/api/auth/register/verify` | Không | Xác minh OTP đăng ký, tạo tài khoản và cấp `access_token` + refresh session |
| POST | `/api/auth/password-reset/request` | Không | Yêu cầu gửi mã OTP đặt lại mật khẩu qua email |
| POST | `/api/auth/password-reset/confirm` | Không | Xác minh OTP, đặt mật khẩu mới và thu hồi các phiên cũ |
| POST | `/api/auth/login` | Không | Đăng nhập bằng email/username và mật khẩu, cấp `access_token` + refresh session |
| POST | `/api/auth/refresh` | Refresh token (cookie/body) | Xoay vòng refresh token và cấp `access_token` mới |
| POST | `/api/auth/logout` | Không (tùy chọn cookie/body) | Thu hồi refresh token hiện tại và xóa cookie (`204`) |
| POST | `/api/auth/change-password` | Đã đăng nhập | Đổi mật khẩu (`{current_password, new_password, client}`); thu hồi mọi phiên cũ rồi trả token mới như đăng nhập; sai mật khẩu hiện tại trả `403` |
| POST | `/api/auth/logout-all` | Đã đăng nhập | Thu hồi mọi access & refresh token của tài khoản (`204`) |
| GET | `/api/auth/me` | Đã đăng nhập | Thông tin tài khoản và hồ sơ hiện tại |
| PATCH | `/api/auth/profile` | Đã đăng nhập | Cập nhật username, email và thông tin hồ sơ theo vai trò |
| PATCH | `/api/auth/avatar` | Đã đăng nhập | Cập nhật hoặc xóa ảnh đại diện: body `{avatar_data: dataURL \| null}` (JPEG/PNG/WebP ≤ 2 MB). Server chuẩn hoá thành WebP 256×256, bỏ EXIF, lưu file; trả `avatar_url` (`avatar_data` luôn `null`, sắp bỏ) |
| GET | `/api/me/export` | Đã đăng nhập | Tải JSON dữ liệu của chính mình (hồ sơ, đơn/ca, đánh giá, thông báo, thanh toán của doanh nghiệp); không có mật khẩu/token. Giới hạn 3 lần/giờ (`429`) |
| DELETE | `/api/me` | Đã đăng nhập | Xoá tài khoản: body `{password}`; sai mật khẩu `403`; admin cuối cùng `409`; thành công `204`. Ẩn danh hoá dữ liệu cá nhân (tên thành "Tài khoản đã xoá"), xoá ảnh/lịch/thông báo/chat/push token, thu hồi mọi phiên, chặn đăng nhập. Giữ đơn ứng tuyển, đánh giá (bỏ nội dung nhận xét của người xoá), gói và giao dịch đã ẩn danh để đối soát. Ca đang mở của doanh nghiệp bị đóng và sinh viên liên quan được báo |
| GET | `/api/media/{key}` | Công khai | Tệp đã tải lên (ảnh đại diện); tên chứa hash nội dung, cache `immutable` |

### Công khai & Trợ lý chat

| Method | Path | Quyền yêu cầu | Mô tả |
|---|---|---|---|
| GET | `/api/public/settings` | Không | Cấu hình công khai (branding, SEO, landing) |
| GET | `/api/public/shifts` | Không | Danh sách ca `OPEN` chưa bắt đầu của doanh nghiệp đã duyệt (`?limit=&offset=`) |
| GET | `/api/plans` | Không | Danh sách các gói đăng ca đang mở bán (`is_active=true`) |
| GET | `/api/payments/config` | Không | Trạng thái thanh toán (`available`, `mode`: `disabled` hoặc `mock`; `sandbox` là bí danh của `mock`) |
| POST | `/api/chat` | Không (tùy chọn Bearer) | Trợ lý chat RAG; sinh viên đã đăng nhập được tư vấn thêm theo lịch cá nhân |
| GET | `/api/chat/history` | Đã đăng nhập | Lấy lịch sử hội thoại chat của người dùng hiện tại |
| DELETE | `/api/chat/history` | Đã đăng nhập | Xóa lịch sử hội thoại chat của người dùng hiện tại |

### Sinh viên — Dashboard, Lịch học, Hồ sơ & Vị trí

| Method | Path | Quyền yêu cầu | Mô tả |
|---|---|---|---|
| GET | `/api/student/dashboard` | `STUDENT` | KPI và các ca mở được gợi ý kèm Match Score |
| GET | `/api/schedules` | `STUDENT` | Danh sách lịch `STUDY`, `BUSY`, `FREE`, `WORK` của sinh viên |
| POST | `/api/schedules` | `STUDENT` | Thêm một khoảng lịch `STUDY`, `BUSY` hoặc `FREE` |
| POST | `/api/schedules/import` | `STUDENT` | Nhập hàng loạt lịch; `replace=true` thay lịch cũ (giữ lịch ca `SHIFT`) |
| POST | `/api/schedules/sync-school` | `STUDENT` | Đồng bộ lịch học từ cổng lịch NoteClass (`source: SCHOOL`) |
| DELETE | `/api/schedules/{schedule_id}` | `STUDENT` | Xóa một mục lịch (không cho xóa lịch ca `SHIFT`) |
| GET | `/api/student/applications` | `STUDENT` | Danh sách đơn ứng tuyển và lời mời của mình |
| PUT | `/api/student/location` | `STUDENT` | Lưu/xóa tọa độ tự nguyện `{latitude, longitude}` (cả hai `null` để xóa) |
| GET | `/api/employers/{employer_id}/profile` | `STUDENT` | Hồ sơ công khai doanh nghiệp, ca mở, lịch sử, đánh giá và trạng thái theo dõi |
| PUT | `/api/employers/{employer_id}/follow` | `STUDENT` | Theo dõi doanh nghiệp để nhận thông báo khi có ca mới |
| DELETE | `/api/employers/{employer_id}/follow` | `STUDENT` | Bỏ theo dõi doanh nghiệp |
| GET | `/api/student/followed-employers` | `STUDENT` | Danh sách doanh nghiệp đang theo dõi |

### Doanh nghiệp — Dashboard, Gói, Thanh toán & Ứng viên

| Method | Path | Quyền yêu cầu | Mô tả |
|---|---|---|---|
| GET | `/api/dashboard` | `EMPLOYER` | KPI, ca gần đây, ứng viên phù hợp, số đơn 7 ngày UTC và 5 ca sắp tới |
| GET | `/api/employer/plan` | `EMPLOYER` | Gói hiện tại, lượt đã dùng/còn lại và thời hạn sử dụng |
| GET | `/api/payments/config` | Không | `available`, `mode` (`disabled`/`mock`), `is_mock`, `order_ttl_minutes` |
| POST | `/api/employer/checkout` | `EMPLOYER` | Tạo đơn mua gói theo giá server, hết hạn sau 15 phút; trả `order_code`, `checkout_url`. Tối đa `PAYMENT_ORDERS_PER_HOUR` (mặc định 10) đơn/giờ, vượt quá trả `429` (chỉ mở khi `PAYMENTS_MODE=mock`) |
| GET | `/api/employer/payments` | `EMPLOYER` | Lịch sử giao dịch mua gói của doanh nghiệp |
| GET | `/api/employer/payments/{payment_id}` | `EMPLOYER` | Chi tiết một giao dịch mua gói của doanh nghiệp |
| POST | `/api/payments/mock/{payment_id}/complete` | `EMPLOYER` (chủ đơn) | Trang mock gửi `{outcome: SUCCESS/FAILED/CANCELLED, method: QR/CARD/WALLET}`; server tự ký HMAC callback rồi xử lý. Thay cho `/api/payments/sandbox/{id}` cũ |
| POST | `/api/payments/webhook` | Không (HMAC SHA-256 `x-edushift-signature` với `PAYMENT_WEBHOOK_SECRET`) | Callback cổng thanh toán, idempotent; đơn hết hạn trả `409` |
| GET | `/api/admin/payments` | `ADMIN` | Danh sách giao dịch, lọc `?status=&employer=&date_from=&date_to=` |
| GET | `/api/admin/payments/{payment_id}` | `ADMIN` | Chi tiết giao dịch (có cờ `is_mock`) |
| POST | `/api/admin/payments/{payment_id}/revoke` | `ADMIN` | Thu hồi gói của giao dịch `SUCCEEDED` (`{reason}`), ghi người/thời điểm và audit |
| GET | `/api/candidates` | `EMPLOYER` | Ứng viên phù hợp với `?shift_id=<UUID>` (mặc định ca mở mới nhất) |
| GET | `/api/students/{student_id}/profile` | `EMPLOYER` | Xem hồ sơ, kỹ năng, lịch sử ứng tuyển và đánh giá của sinh viên |

### Ca làm, Đơn ứng tuyển, Chấm công & Đánh giá

| Method | Path | Quyền yêu cầu | Mô tả |
|---|---|---|---|
| GET | `/api/shifts` | `STUDENT` / `EMPLOYER` / `ADMIN` | Danh sách ca theo vai trò; lọc `?status=`. Sinh viên chỉ thấy ca mở chưa bắt đầu và có thêm `q`, `date_from`, `date_to` (ngày Việt Nam), `min_rate`, `skill`, `sort=start_time\|rate_desc`, `limit`, `offset`; tổng số nằm ở header `X-Total-Count` |
| POST | `/api/shifts` | `EMPLOYER` (đã xác minh) | Tạo ca mới (kiểm tra và trừ lượt Free/gói trong transaction) |
| POST | `/api/shifts/bulk` | `EMPLOYER` (đã xác minh) | Đăng cùng một ca cho nhiều ngày (`slots`, tối đa 31); mỗi ca tốn 1 lượt, sai một ngày hoặc thiếu lượt thì không tạo ca nào |
| GET | `/api/shifts/{shift_id}` | `STUDENT` / `EMPLOYER` / `ADMIN` | Chi tiết ca; sinh viên nhận thêm Match Score và trạng thái đơn/chấm công |
| PATCH | `/api/shifts/{shift_id}` | `EMPLOYER` (chủ ca) | Sửa ca chưa bắt đầu (chỉ gửi trường cần đổi). Đã có sinh viên nhận ca thì không đổi được giờ/địa điểm và không giảm được lương (`409`) |
| PATCH | `/api/shifts/{shift_id}/status` | `EMPLOYER` (chủ ca) | Mở (`OPEN`) hoặc đóng (`CLOSED`) tuyển cho ca |
| POST | `/api/shifts/{shift_id}/invitations` | `EMPLOYER` (chủ ca) | Mời sinh viên phù hợp lịch nhận ca (`INVITED`) |
| POST | `/api/shifts/{shift_id}/invitations/bulk` | `EMPLOYER` (chủ ca) | Mời tối đa 20 sinh viên (`{student_ids}`), trả kết quả từng người |
| GET | `/api/shifts/{shift_id}/applications` | `EMPLOYER` (chủ ca) | Danh sách đơn ứng tuyển của ca |
| POST | `/api/shifts/{shift_id}/applications/decide` | `EMPLOYER` (chủ ca) | Nhận hoặc từ chối nhiều đơn (`{action: ACCEPT\|REJECT, application_ids}`), trả kết quả từng đơn |
| POST | `/api/applications` | `STUDENT` | Ứng tuyển vào ca mở (`{shift_id}`); dùng lại được sau khi rút đơn |
| POST | `/api/applications/{application_id}/withdraw` | `STUDENT` | Rút đơn `PENDING` (`WITHDRAWN`), doanh nghiệp được báo |
| PATCH | `/api/applications/{application_id}/accept` | `EMPLOYER` (chủ ca) | Chấp nhận đơn `PENDING` và tự xếp ca vào lịch sinh viên |
| PATCH | `/api/applications/{application_id}/reject` | `EMPLOYER` (chủ ca) | Từ chối đơn `PENDING` |
| PATCH | `/api/applications/{application_id}/respond` | `STUDENT` | Trả lời lời mời `INVITED` (`{accept: true|false}`) |
| POST | `/api/applications/{application_id}/cancel` | `EMPLOYER` (chủ ca) | Hủy ca đã nhận (`ACCEPTED`/`LEAVE_REQUESTED`) trước khi check-in |
| POST | `/api/applications/{application_id}/leave-request` | `STUDENT` | Gửi yêu cầu xin nghỉ ca đã nhận, trước giờ bắt đầu và khi chưa check-in |
| PATCH | `/api/applications/{application_id}/leave-request` | `EMPLOYER` (chủ ca) | Duyệt hoặc từ chối yêu cầu xin nghỉ ca của sinh viên |
| PATCH | `/api/applications/{application_id}/check-in` | `STUDENT` | Check-in ca đã nhận từ 30 phút trước đến giờ kết thúc |
| PATCH | `/api/applications/{application_id}/check-out` | `STUDENT` | Check-out sau giờ kết thúc khi đã check-in |
| PATCH | `/api/applications/{application_id}/complete` | `EMPLOYER` (chủ ca) | Xác nhận hoàn thành chấm công sau check-out (`COMPLETED`) |
| POST | `/api/applications/{application_id}/reviews` | `STUDENT` / `EMPLOYER` (thuộc đơn) | Đánh giá 1–5 sao sau khi đơn thành `COMPLETED` |

### Thông báo & Push token

| Method | Path | Quyền yêu cầu | Mô tả |
|---|---|---|---|
| GET | `/api/notifications` | Đã đăng nhập | Danh sách tối đa 30 thông báo trong app gần nhất |
| PATCH | `/api/notifications/read-all` | Đã đăng nhập | Đánh dấu tất cả thông báo của mình đã đọc |
| PATCH | `/api/notifications/{notification_id}/read` | Đã đăng nhập | Đánh dấu một thông báo đã đọc |
| POST | `/api/push-tokens` | `STUDENT` | Đăng ký Expo push token của thiết bị (`{token, platform}`) |
| DELETE | `/api/push-tokens` | `STUDENT` | Hủy Expo push token của thiết bị |

### Quản trị (`ADMIN`)

| Method | Path | Quyền yêu cầu | Mô tả |
|---|---|---|---|
| GET | `/api/admin/dashboard` | `ADMIN` | Thống kê tổng quan và 8 tài khoản mới nhất |
| GET | `/api/admin/settings` | `ADMIN` | Toàn bộ cấu hình hệ thống |
| PUT | `/api/admin/settings/{key}` | `ADMIN` | Cập nhật cấu hình branding, SEO hoặc landing |
| GET | `/api/admin/users` | `ADMIN` | Tìm/lọc danh sách người dùng (`?q=&role=`) |
| POST | `/api/admin/users` | `ADMIN` | Tạo tài khoản `STUDENT`, `EMPLOYER` hoặc `ADMIN` |
| GET | `/api/admin/users/{target_id}` | `ADMIN` | Chi tiết một tài khoản người dùng |
| PATCH | `/api/admin/users/{target_id}` | `ADMIN` | Sửa hồ sơ, vai trò (khi chưa có lịch sử) hoặc khóa/mở khóa (`is_active`) |
| DELETE | `/api/admin/users/{target_id}` | `ADMIN` | Xóa mềm tài khoản (`deleted_at`, khóa đăng nhập, giữ lịch sử) |
| PATCH | `/api/admin/employers/{employer_id}/verify` | `ADMIN` | Xác minh hoặc thu hồi xác minh doanh nghiệp; trả `409` nếu doanh nghiệp chưa có `tax_code` (trừ doanh nghiệp mô phỏng) |
| GET | `/api/admin/shifts` | `ADMIN` | Danh sách toàn bộ ca làm trên hệ thống |
| GET | `/api/admin/plans` | `ADMIN` | Danh sách toàn bộ gói đăng ca (kể cả gói ngừng bán) |
| POST | `/api/admin/plans` | `ADMIN` | Tạo gói đăng ca trả phí mới |
| PATCH | `/api/admin/plans/{plan_id}` | `ADMIN` | Sửa tên, giá, lượt, thời hạn, mô tả hoặc trạng thái bán của gói |
| GET | `/api/admin/notification-policies` | `ADMIN` | Danh sách mẫu và cấu hình kênh thông báo theo `kind` |
| PATCH | `/api/admin/notification-policies/{kind}` | `ADMIN` | Sửa mẫu `{title}`/`{body}` và bật/tắt kênh `in_app`/`email`/`push` |
| GET | `/api/admin/notification-policies/{kind}/preview` | `ADMIN` | Xem trước tiêu đề và nội dung mẫu thông báo đã lưu |

Thông báo luôn được lưu trong database để xem tại `/api/notifications` (khi `in_app_enabled=true`). Worker `python -m app.push_worker` gửi push chung chung qua Expo Push Service cho token sinh viên đăng ký trong 30 ngày gần nhất; không đưa tên ca hoặc nội dung riêng tư lên màn hình khóa. Worker thử lại tối đa 5 lần với thời gian chờ tăng dần khi Expo hoặc SMTP trả lỗi tạm thời, và xóa token khi Expo báo `DeviceNotRegistered`. Token chỉ dùng cho một tài khoản tại một thời điểm. Cần EAS project ID và bản build native trên thiết bị thật để kiểm tra push đầu cuối.

## Xác minh, gói đăng ca và vận hành tuyển dụng

- Doanh nghiệp mới đăng ký cần được quản trị viên xác minh qua `PATCH /api/admin/employers/{employer_id}/verify` trước khi đăng ca.
- `tax_code` (mã số thuế) nhận khi đăng ký, trong `PATCH /api/auth/profile` và trong API tài khoản của admin: 10 số (có số kiểm tra), 10 số kèm 3 số chi nhánh, hoặc 12 số của hộ kinh doanh. Chỉ chủ tài khoản và admin xem được. Doanh nghiệp đã duyệt không tự đổi mã được (`409`).
- `is_simulated` (doanh nghiệp mô phỏng, dùng để demo): chỉ admin đặt được, khi gọi `POST /api/admin/users`, và không đổi được sau đó. Tài khoản này được duyệt ngay, không có `tax_code` (`409`/`422` nếu gửi). Mọi tên doanh nghiệp trả về cho người khác có tiền tố `[Mô phỏng]`; chi tiết ca và hồ sơ công khai có thêm `is_simulated`, và `verified` luôn là `false`.
- Match Score: phần thời gian được 60 điểm khi sinh viên có lịch `STUDY`, `BUSY` hoặc `FREE` trong vòng 7 ngày quanh ca, chỉ 30 điểm và lý do “Chưa khai báo lịch quanh ngày này” khi chưa có. Kỹ năng tối đa 25 điểm, đánh giá tối đa 15 điểm; nếu biết vị trí thì 10% điểm tính theo khoảng cách.
- Mỗi doanh nghiệp có tổng cộng **5 lượt đăng ca Free**. Hết lượt Free hoặc gói trả phí hết lượt/hết hạn, `POST /api/shifts` trả `402`. Thanh toán hiện **chỉ có cổng giả lập** (`PAYMENTS_MODE=mock`, `sandbox` là bí danh, `disabled` để tắt; không trừ tiền thật). Trạng thái giao dịch: `PENDING` → `SUCCEEDED` / `FAILED` / `CANCELLED` / `EXPIRED` (15 phút); trạng thái cuối không đổi và callback lặp là idempotent.
- Chủ ca dùng `PATCH /api/shifts/{shift_id}/status` với `OPEN` hoặc `CLOSED` để mở/đóng tuyển. Ca tự chuyển `FULL` khi đã nhận đủ người và không thể mở lại khi đã bắt đầu. Đóng ca đủ người thì sinh viên đã nhận vẫn giữ ca; mở lại khi vẫn kín chỗ sẽ về `FULL`. Khi đóng, các lời mời chưa trả lời chuyển `CANCELLED` (bởi `EMPLOYER`), sinh viên được báo và có thể được mời lại.
- Chủ ca dùng `POST /api/shifts/{shift_id}/invitations` với `student_id` để mời sinh viên phù hợp. Sinh viên trả lời qua `PATCH /api/applications/{application_id}/respond` với `accept` (`true`/`false`). Chủ ca có thể hủy ca đã nhận (`POST /api/applications/{application_id}/cancel`) trước check-in; sinh viên có thể gửi yêu cầu xin nghỉ (`POST /api/applications/{application_id}/leave-request`) và chủ ca duyệt/từ chối (`PATCH /api/applications/{application_id}/leave-request`).

### Tuyển hàng loạt

`POST /api/shifts/bulk` nhận các trường của `POST /api/shifts` nhưng thay `start_time`/`end_time` bằng `slots: [{start_time, end_time}]`, trả `{shifts, matched_students}`. Ca qua đêm là ca có `end_time` ở ngày hôm sau. Mỗi sinh viên chỉ nhận một thông báo cho cả đợt đăng; thông báo về nhiều ca có `shift_id` là `null`.

`applications/decide` và `invitations/bulk` trả `200` với `{succeeded, results: [{id, ok, status, error}]}`. Một mục lỗi không ảnh hưởng mục khác; chỗ trống được cấp theo thứ tự gửi lên. Số lời mời đang chờ của một ca tối đa là 3 lần số người cần và không thấp hơn 10, áp dụng cả khi mời từng người.

Sinh viên không thể được nhận vào hai ca trùng giờ (`409`), kể cả khi hai doanh nghiệp nhận cùng lúc. Trùng lịch học hoặc lịch bận tự khai thì không chặn. Danh sách và chi tiết ca của sinh viên có `shift_conflict: true` khi ca trùng giờ với ca đã nhận.

## Chấm công và đánh giá

Sinh viên đã nhận ca có thể check-in trong khoảng từ 30 phút trước giờ bắt đầu đến giờ kết thúc. Check-out chỉ được phép sau giờ kết thúc. Doanh nghiệp xem mốc chấm công trong danh sách đơn và xác nhận hoàn thành sau check-out. Mỗi phía chỉ đánh giá một lần, từ 1 đến 5 sao, sau khi đơn thành `COMPLETED`. Trung bình sao của sinh viên và doanh nghiệp được tính từ review đã lưu.

## Lỗi

`400` dữ liệu sai, `401` thiếu/sai token, `402` hết lượt đăng ca, `403` sai role hoặc chưa xác minh, `404` không tìm thấy, `409` trùng hoặc xung đột lịch/trạng thái, `413` ảnh/logo vượt giới hạn, `422` lỗi validation, `429` giới hạn gửi lại/sai OTP hoặc vượt ngưỡng thử đăng nhập/yêu cầu đặt lại mật khẩu, `502` lỗi cổng lịch trường, `503` dịch vụ chưa cấu hình (SMTP/payment/plan). Body có dạng `{ "detail": "..." }`.

## Lịch và Match Score

```json
POST /api/schedules/import
{
  "replace": true,
  "items": [
    {"title": "Toán", "type": "STUDY", "start_time": "2026-10-12T08:00:00+07:00", "end_time": "2026-10-12T10:00:00+07:00"},
    {"title": "Rảnh buổi chiều", "type": "FREE", "start_time": "2026-10-12T13:00:00+07:00", "end_time": "2026-10-12T17:00:00+07:00"}
  ]
}
```

Thời gian có múi giờ được đổi sang UTC trước khi lưu. `STUDY` và `BUSY` chặn ca giao nhau; nếu có lịch `FREE`, ca phải nằm trọn trong thời gian rảnh. Điểm cơ bản gồm lịch 60, kỹ năng 25, đánh giá 15; xung đột thời gian được 0. Điểm đánh giá chỉ lấy từ review thật; sinh viên chưa có review không được gán sẵn 5 sao. Khi cả hai phía tự nhập tọa độ, điểm cơ bản chiếm 90% và khoảng cách theo bốn mức chiếm tối đa 10 điểm. API ứng viên không trả lịch hay tọa độ cá nhân.

`POST /api/shifts` trả thêm `matched_students` và tạo thông báo cho sinh viên có điểm từ 80 (trừ người đang theo dõi doanh nghiệp vì đã nhận thông báo `FOLLOWED_EMPLOYER`). Điểm ở `/api/applications` được tính lại khi ứng tuyển để phản ánh lịch mới nhất.

`GET /api/dashboard` trả `activity_7_days: [{date, applications}]` cho 7 ngày UTC liên tiếp và `upcoming_schedule` gồm tối đa 5 ca chưa bắt đầu, không tính bản nháp. Mọi dữ liệu đều giới hạn theo doanh nghiệp đăng nhập. Thời gian của ca trong API có múi giờ UTC để trình duyệt hiển thị đúng giờ địa phương.

`GET /api/shifts/{shift_id}` yêu cầu đăng nhập. Sinh viên chỉ xem được ca mở hoặc ca mình đã ứng tuyển. Với sinh viên, `available` cho biết lịch có cho phép ứng tuyển hay không, còn `applied` dùng để vô hiệu hóa nút ứng tuyển lại. Backend vẫn kiểm tra trạng thái ca, giờ bắt đầu, lịch và đơn trùng tại `POST /api/applications`. Thời gian lịch và thông báo cũng trả kèm múi giờ UTC.

Khi doanh nghiệp chấp nhận đơn đang `PENDING`, API kiểm tra quyền sở hữu ca, số chỗ còn lại và lịch mới nhất của sinh viên. Đơn chuyển sang `ACCEPTED`; `GET /api/schedules` tự có thêm mục `type: "WORK"`, `source: "SHIFT"`, `application_id` và `shift_id` tương ứng ca đã nhận. Mục này chặn các ca trùng giờ khi matching. Khung `FREE` gốc được giữ để thấy ca được xếp trong giờ rảnh; mục `WORK` không thể xóa thủ công và không bị xóa khi nhập lịch với `replace=true` hoặc đồng bộ trường. Sinh viên nhận thông báo ca đã được duyệt.

Đồng bộ cổng trường: `POST /api/schedules/sync-school` với body `{"username":"<mã sinh viên>","password":"<mật khẩu cổng trường>"}`. API đọc cấu trúc `date`/`timelearn`/`title`/`desc` của NoteClass, đổi giờ Việt Nam sang UTC, và thay riêng các mục có `source: "SCHOOL"`. Lịch nhập tay (`source: "MANUAL"`) được giữ lại. API chuyển tài khoản và mật khẩu cổng trường tới dịch vụ bên thứ ba `api.lichhocsv.com`, không lưu vào database; client phải báo rõ điều này và lấy sự đồng ý của sinh viên trước khi gọi. Triển khai công khai cần HTTPS.
