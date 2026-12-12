# Triển khai EduShift trên VPS với aaPanel và Nginx

Tài liệu bắt đầu nhanh và chính sách seed/migration nằm tại
[`docs/START_HERE.md`](../docs/START_HERE.md). Nếu VPS đã có dữ liệu, đọc mục
“Cập nhật VPS đã có dữ liệu” trước khi chạy bất kỳ lệnh nào.

Ứng dụng chạy bằng Docker Compose trong /opt/edushift. Giữ site root
/www/wwwroot/edushift.site cho aaPanel/Nginx; không đặt .env chứa mật khẩu
trong thư mục web. Nginx chuyển edushift.site tới web và
api.edushift.site tới API. Trình duyệt web vẫn gọi /api qua proxy nội bộ
của Next.js; mobile gọi https://api.edushift.site.

## 1. VPS và DNS

- Cài Docker Engine và Docker Compose plugin; kiểm tra bằng docker compose version. Không cần cài Node.js, Python hoặc PostgreSQL trên host.
- Với máy 2 GB RAM, bật swap 2 GB nếu chưa có, theo dõi free -h và df -h. Giữ vài GB trống cho image, log và backup.
- Tạo A record @ và api về IP VPS; thêm www nếu muốn dùng www.edushift.site.
- Chỉ mở 80/443 và SSH trong firewall; giới hạn cổng quản trị aaPanel theo IP của bạn. Không mở 3000, 8000 hay 5432 ra Internet.
- Tạo SSH user riêng để deploy, cấp quyền chạy Docker và cho user đó sở hữu /opt/edushift (ví dụ: sudo install -d -o deploy -g deploy -m 750 /opt/edushift). User thuộc nhóm docker có quyền tương đương root, nên chỉ cấp cho user tin cậy.

## 2. Biến môi trường và SMTP

Chép deploy/.env.example thành /opt/edushift/.env, sửa các giá trị
và đặt quyền chmod 600 /opt/edushift/.env. Dùng openssl rand -hex 24 cho
POSTGRES_PASSWORD và đặt đúng cùng mật khẩu trong DATABASE_URL. Dùng một
giá trị khác từ openssl rand -hex 32 cho JWT_SECRET. Không đổi mật khẩu
PostgreSQL trong .env sau khi volume đã tạo nếu chưa đổi mật khẩu trong DB.

OTP cần dịch vụ SMTP gửi thư thật. Xác minh domain gửi trên dịch vụ đó,
thêm DNS SPF/DKIM/DMARC theo hướng dẫn của họ, rồi điền SMTP_HOST,
SMTP_PORT, SMTP_FROM, SMTP_USERNAME, SMTP_PASSWORD và STARTTLS/SSL.
Mailpit chỉ dùng ở máy phát triển. Compose production yêu cầu SMTP để
tránh mở đăng ký khi thư OTP không thể được gửi.

Sau khi API chạy, tạo admin bằng lệnh dưới đây. Không chạy seed.py trên
production vì script đó tạo tài khoản demo có mật khẩu cố định.

~~~bash
cd /opt/edushift
docker compose --env-file .env -f compose.prod.yml exec api python -m app.create_admin admin@edushift.site
~~~

Lệnh hỏi mật khẩu trực tiếp, không ghi mật khẩu vào lịch sử shell.

Lệnh trên chỉ tạo admin khi email hoặc username chưa tồn tại; nó không reset
database và không sửa các tài khoản đã có. Khi cập nhật một VPS đang chạy, hãy
backup PostgreSQL trước, pull image rồi `up -d --remove-orphans`. Không chạy
`docker compose down -v`, không xóa volume `postgres_data` và không gọi
`python -m seed` trên production. API và `push-worker` tự chạy
`python -m app.db_bootstrap` (có PostgreSQL advisory lock) trước khi khởi động
để nâng cấp schema qua Alembic.

### Backup trước khi triển khai phase Alembic và quy trình rollback

Trước khi triển khai bản chuyển sang Alembic lần đầu trên VPS đã có dữ liệu,
bắt buộc tạo bản sao lưu PostgreSQL:

~~~bash
cd /opt/edushift
mkdir -p backups
docker compose --env-file .env -f compose.prod.yml exec -T db \
  pg_dump -U edushift -d edushift -Fc > "backups/edushift-before-alembic-$(date -u +%Y%m%dT%H%M%SZ).dump"
~~~

(`deploy/deploy.sh` cũng tự chạy `pg_dump` vào `backups/` trước khi pull và
khởi động image mới.) Với database cũ chưa có bảng `alembic_version`,
`python -m app.db_bootstrap` tự chạy nốt tập câu lệnh legacy đóng băng một lần
cuối, `alembic stamp 0001_baseline` rồi `alembic upgrade head`.

Lưu ý: revision gốc `0001_baseline` không hỗ trợ `alembic downgrade` (ném
`NotImplementedError`). Nếu cần rollback sau khi deploy lỗi:

1. Dừng `api` và `push-worker` trước khi khôi phục dữ liệu:
   `docker compose --env-file .env -f compose.prod.yml stop api push-worker`
2. Nếu schema đã thay đổi qua các migration sau `0001_baseline` và image cũ
   không tương thích, khôi phục bản backup `pg_dump` trước deploy:
   `docker compose --env-file .env -f compose.prod.yml exec -T db pg_restore -U edushift -d edushift --clean --if-exists < backups/<file>.dump`
   (hoặc chạy `alembic downgrade <rev>` đối với các revision sau `0001_baseline` nếu có downgrade an toàn).
3. Đặt lại `IMAGE_TAG=<tag-trước>` trong `/opt/edushift/.env` và khởi động lại:
   `docker compose --env-file .env -f compose.prod.yml up -d --remove-orphans`

## 3. aaPanel và Nginx

Tạo site edushift.site với root /www/wwwroot/edushift.site; tạo site thứ
hai api.edushift.site với một root rỗng riêng. Trong Reverse Proxy của
aaPanel, chuyển toàn bộ / của site web đến http://127.0.0.1:3000 và của
site API đến http://127.0.0.1:8000. Bật chuyển tiếp Host và các header
X-Forwarded-For, X-Forwarded-Proto. Cấp chứng chỉ Let's Encrypt cho cả
hai host, bật chuyển HTTP sang HTTPS và tự gia hạn.

~~~bash
curl -fsS https://api.edushift.site/api/health
curl -I https://edushift.site/
~~~

Web dùng /api cùng origin nên không cần URL API công khai cho web.
Trong EAS preview và production, đặt EXPO_PUBLIC_API_URL thành
https://api.edushift.site rồi build lại mobile; APK/IPA cũ đang trỏ
localhost/LAN sẽ không tự đổi URL.

## 4. CD khi merge vào main

Workflow CI and publish images chạy test, đẩy image lên GHCR rồi SSH vào
VPS để triển khai đúng tag sha-<commit>. Trước lần merge đầu tiên:

1. Tạo khóa SSH Ed25519 riêng cho CD. Thêm public key vào authorized_keys
   của SSH user trên VPS; lưu private key trong GitHub Actions secret
   VPS_SSH_KEY, không gửi khóa qua chat.
2. Tạo secrets VPS_HOST (IP hoặc hostname), VPS_USER (SSH user) và
   VPS_KNOWN_HOSTS (dòng host key của VPS). Lấy host key qua ssh-keyscan
   và đối chiếu fingerprint qua console VPS trước khi tin cậy.
3. Đảm bảo user có thể ghi /opt/edushift, chạy docker compose, và đã có
   .env như trên. Workflow sẽ chép compose.prod.yml và deploy.sh vào
   thư mục đó, đăng nhập GHCR bằng token của workflow rồi pull image.
4. Merge dev vào main sau khi secrets, DNS, SSL và SMTP sẵn sàng.

Sau mỗi deploy, script kiểm tra API và web qua loopback. Nếu bản mới
không khỏe và có tag trước đó trong .env, script thử khởi động lại tag
trước. Rollback image không tự khôi phục dữ liệu PostgreSQL.

Các gói đăng ca và dữ liệu thuê bao được khởi tạo qua Alembic khi bootstrap
database (`python -m app.db_bootstrap`; head hiện tại `0005_simulated_employer`).
Trước lần phát hành này, sao lưu PostgreSQL và kiểm tra có thể khôi phục. Khi
rollback, xem log API và kiểm tra `/api/health`, `/api/plans`, đăng nhập và tạo
ca trên môi trường thử trước khi đổi tag. Không xóa bảng mới hoặc chỉnh ngược
schema khi chưa đối chiếu dữ liệu giao dịch. Thanh toán
hiện chỉ có cổng **giả lập (mock)**: không trừ tiền thật, trang thanh toán hiện
cảnh báo "Thanh toán thử nghiệm – không trừ tiền". Chủ hệ thống cần thêm vào
`/opt/edushift/.env` các dòng sau (rồi `docker compose --env-file .env -f compose.prod.yml up -d`):

~~~bash
PAYMENTS_MODE=mock                      # disabled = tắt hẳn thanh toán
PAYMENT_WEBHOOK_SECRET=<openssl rand -hex 32>   # >= 32 ký tự; khóa HMAC ký callback
PAYMENT_ORDERS_PER_HOUR=10              # tùy chọn: số đơn tối đa / doanh nghiệp / giờ
~~~

Nếu bỏ trống `PAYMENT_WEBHOOK_SECRET`, API tự suy ra khóa từ `JWT_SECRET`; nếu đặt
mà ngắn hơn 32 ký tự thì API từ chối khởi động. `PAYMENTS_MODE=sandbox` vẫn được
chấp nhận như bí danh của `mock`. Tùy chọn khác: `API_WORKERS` (mặc định 2), `DB_POOL_SIZE`/`DB_MAX_OVERFLOW`, `PUBLIC_CACHE_SECONDS` (mặc định 10). Migration `0003_payment_gateway_mock` tự chạy khi
bootstrap (đổi trạng thái `SUCCESS` cũ thành `SUCCEEDED`). Quản trị viên xem và
thu hồi gói ở mục "Giao dịch" (`/admin/payments`). Chỉ bật cổng thật sau khi tích
hợp provider mới, xác thực webhook HTTPS và kiểm thử đối soát.

## 5. Vận hành

~~~bash
cd /opt/edushift
docker compose --env-file .env -f compose.prod.yml ps
docker compose --env-file .env -f compose.prod.yml logs --tail=100 api web
~~~

### Trợ lý AI (khung chat)

Trợ lý chỉ trả lời trong phạm vi EduShift: mỗi câu hỏi được so với bộ hướng dẫn
(`backend/app/chat_knowledge.py`, lọc theo vai trò) và dữ liệu của chính người hỏi
(ca đang tuyển theo giờ Việt Nam, lịch học, lượt đăng còn lại...), rồi mới gửi cho
model. Model được gọi qua chuẩn OpenAI `/chat/completions`, thử lần lượt theo
`LLM_PROVIDERS`; bên nào báo hết hạn mức (429) thì nghỉ một lúc và chuyển bên kế
tiếp. Hết cả thì trợ lý dùng câu trả lời soạn sẵn, nên site không bao giờ "câm".

Ví dụ trong `/opt/edushift/.env` (chủ dự án tự tạo key và tự điền):

~~~env
LLM_PROVIDERS=groq,gemini
LLM_GROQ_API_KEY=...            # console.groq.com > API Keys
LLM_GROQ_MODEL=...              # chọn một model mở trong console.groq.com > Models
LLM_GEMINI_API_KEY=...          # aistudio.google.com > Get API key
LLM_GEMINI_MODEL=...            # ví dụ model "flash" đang có trong AI Studio
CHAT_LIMIT_PER_MINUTE=20
CHAT_LIMIT_PER_DAY=200
~~~

Sau đó `docker compose --env-file .env -f compose.prod.yml up -d api`. Mục
"Cấu hình hệ thống > Trợ lý AI" của admin cho biết từng bên đã sẵn sàng chưa, số
câu trả lời và lỗi trong 24 giờ (không hiện key).

- Mỗi nhà cung cấp chỉ dùng **một** key của chính tài khoản mình; không xoay vòng
  nhiều key để lách hạn mức (`GEMINI_API_KEYS` cũ nay chỉ lấy key đầu tiên).
- Khi có máy chạy được model (GPU hoặc RAM lớn), chạy Ollama hoặc vLLM rồi thêm
  `local` vào đầu `LLM_PROVIDERS` với `LLM_LOCAL_BASE_URL=http://<máy>:11434/v1`
  và `LLM_LOCAL_MODEL`; máy chủ nội bộ không cần key. VPS 2 GB hiện tại không đủ
  để tự chạy model.
- Muốn thêm nhà cung cấp khác tương thích OpenAI: đặt tên mới trong
  `LLM_PROVIDERS` và khai báo `LLM_<TÊN>_BASE_URL/API_KEY/MODEL`, đồng thời thêm
  các biến đó vào phần `environment` của `compose.prod.yml`.

### Giám sát và log

- `.github/workflows/uptime.yml` kiểm tra https://edushift.site, https://api.edushift.site/api/health
  và https://edushift.site/api/health (web proxy sang API) mỗi 15 phút. Khi lỗi, workflow mở (hoặc
  comment vào) một issue nhãn `uptime`, và tự đóng issue khi hệ thống khỏe lại.
- API ghi log JSON một dòng mỗi request ra stdout (`ts`, `level`, `request_id`, `method`, `path`,
  `status`, `duration_ms`, `user_id`; không ghi token, mật khẩu hay query string). Xem bằng
  `docker compose --env-file .env -f compose.prod.yml logs --tail=100 api`.
- Mỗi response có header `X-Request-ID` (nhận giá trị hợp lệ từ client hoặc tự sinh). Lỗi 500 trả
  thêm `request_id` trong body; dùng giá trị này để tìm đúng dòng log (kèm stack trace).
- Biến môi trường (trong `.env`): `LOG_LEVEL` (mặc định INFO), `LOG_FORMAT=json|text` (mặc định
  json trên production), `SENTRY_DSN` (tùy chọn; để trống là tắt Sentry).

### Backup và khôi phục

Workflow CD chép `backup.sh` và `restore.sh` vào /opt/edushift cùng `deploy.sh`.
`backup.sh` dùng `pg_dump -Fc` và tar volume `edushift_media`, ghi vào
`/opt/edushift/backups/daily` (giữ 7 bản mới nhất) và sao thêm vào
`/opt/edushift/backups/weekly` vào Chủ nhật (giữ 4 bản). Thoát với mã khác 0 khi lỗi; `flock`
chặn chạy chồng. Nếu đặt `BACKUP_RCLONE_REMOTE` (ví dụ `myremote:edushift-backups`) trong `.env`
thì bản mới được `rclone copy` ra nơi khác; không đặt thì script chỉ ghi log là chưa cấu hình
off-site.

~~~bash
# Chạy tay một lần để kiểm tra
cd /opt/edushift && bash backup.sh
# Cron hằng ngày lúc 02:30 giờ VN = 19:30 UTC, máy chạy UTC (crontab -e của user deploy)
30 19 * * * /opt/edushift/backup.sh >> /var/log/edushift-backup.log 2>&1
~~~

Khôi phục (xóa dữ liệu hiện tại, nên script hỏi xác nhận; thêm `--yes` để bỏ qua):

~~~bash
cd /opt/edushift
ls backups/daily backups/weekly
bash restore.sh backups/daily/edushift-db-<thời-gian>.dump backups/daily/edushift-media-<thời-gian>.tgz
# Chỉ khôi phục database: bỏ tham số thứ hai
~~~

Script dừng `web`, `push-worker`, `api`, chạy `pg_restore --clean --single-transaction`, thay nội
dung volume media, rồi khởi động lại dịch vụ. Nếu khôi phục lỗi, dịch vụ được giữ ở trạng thái dừng
để bạn kiểm tra. Thử khôi phục định kỳ trên máy khác; theo dõi dung lượng đĩa (máy có 30 GB),
cấu hình log rotation cho `/var/log/edushift-backup.log` và dọn image cũ khi cần.

### Việc chủ dự án cần làm trên VPS

- [x] (2026-12-11, crontab của user `deploy`, 19:30 UTC = 2:30 giờ VN) Cài cron backup bằng dòng ở mục trên (`crontab -e`), chạy thử `bash /opt/edushift/backup.sh`
      một lần sau deploy đầu tiên có script này, và kiểm tra có file trong `backups/daily`.
- [ ] (Tùy chọn) Cài và cấu hình `rclone`, rồi thêm `BACKUP_RCLONE_REMOTE=<remote>:<thư-mục>` vào
      `/opt/edushift/.env` để có bản sao off-site.
- [x] (2026-12-11, 4 ảnh) Chạy một lần để chuyển ảnh đại diện cũ ra file (an toàn khi chạy lại):
      `cd /opt/edushift && docker compose --env-file .env -f compose.prod.yml run --rm api python -m app.scripts.migrate_avatars`
- [ ] (Tùy chọn) Tạo project Sentry và đặt `SENTRY_DSN` trong `.env`, rồi
      `docker compose --env-file .env -f compose.prod.yml up -d api`.
- [ ] (Tùy chọn) Đặt `LOG_LEVEL=DEBUG` khi cần điều tra (mặc định INFO).
- [ ] Bật thông báo email cho issue nhãn `uptime` trong GitHub (Watch > Custom > Issues).

### Ảnh đại diện (media)

Từ phase lưu ảnh ra file, ảnh đại diện nằm trong volume Docker `media`
(`/app/media` trong container API) và được phục vụ tại `/api/media/...`, nên
reverse proxy hiện có cho `/api` đã bao luôn phần này. Cần sao lưu volume này
cùng với database, ví dụ:

~~~bash
docker run --rm -v edushift_media:/media -v "$PWD/backups:/backup" alpine   tar czf "/backup/media-$(date -u +%Y%m%dT%H%M%SZ).tgz" -C /media .
~~~

Chuyển ảnh cũ (base64 trong DB) ra file một lần bằng lệnh `migrate_avatars` trong checklist
“Việc chủ dự án cần làm trên VPS” ở trên; lệnh chạy lại nhiều lần vẫn an toàn. Khi đã chạy xong trên production, một
migration sau có thể xóa hẳn cột `users.avatar_data`.
