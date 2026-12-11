# Chuyển hướng www.edushift.site -> edushift.site (aaPanel / nginx)

Mục tiêu: mọi truy cập `http(s)://www.edushift.site/...` được chuyển vĩnh viễn (301) sang
`https://edushift.site/...`, giữ nguyên đường dẫn và query. Việc này giúp SEO không bị chia đôi
và khớp `NEXT_PUBLIC_SITE_URL=https://edushift.site` (canonical, sitemap, robots).

> **Đã áp dụng ngày 2026-12-11** trên VPS: `www` đi qua Cloudflare (proxied) nên Cloudflare lo chứng chỉ cho
> khách; origin dùng lại chứng chỉ của tên miền chính trong file riêng
> `/www/server/panel/vhost/nginx/www.edushift.site.conf`. Phần dưới chỉ cần khi tắt proxy Cloudflare hoặc
> chuyển chế độ SSL sang Full (strict).

## 1. DNS

Bảo đảm có bản ghi cho `www` (A trỏ cùng IP VPS với `edushift.site`, hoặc CNAME `www` -> `edushift.site`).

## 2. Chứng chỉ SSL cho www

Chứng chỉ hiện tại phải bao phủ cả `www.edushift.site`, nếu không trình duyệt báo lỗi chứng chỉ
**trước khi** kịp chuyển hướng (301 chỉ chạy sau khi bắt tay TLS thành công).

- aaPanel: Website -> thêm `www.edushift.site` làm **tên miền phụ** của site `edushift.site`
  (hoặc tạo site riêng cho `www.edushift.site`) -> SSL -> Let's Encrypt -> tick cả
  `edushift.site` và `www.edushift.site` -> Apply (xác thực qua file, cần DNS www đã trỏ đúng).
- Hoặc dòng lệnh: `certbot certonly --webroot -w <webroot> -d edushift.site -d www.edushift.site`.

## 3. Cấu hình nginx

Cách A (khuyên dùng): tạo site riêng `www.edushift.site` trong aaPanel, bật SSL (bước 2), rồi dán vào
**Config** của site đó (thay phần `server { ... }` mặc định, giữ đường dẫn chứng chỉ do aaPanel sinh):

```nginx
server {
    listen 80;
    listen 443 ssl http2;
    server_name www.edushift.site;

    # Đường dẫn chứng chỉ do aaPanel tạo cho site này
    ssl_certificate     /www/server/panel/vhost/cert/www.edushift.site/fullchain.pem;
    ssl_certificate_key /www/server/panel/vhost/cert/www.edushift.site/privkey.pem;

    # Cho phép gia hạn Let's Encrypt qua HTTP
    location ^~ /.well-known/acme-challenge/ {
        root /www/wwwroot/www.edushift.site;
    }

    location / {
        return 301 https://edushift.site$request_uri;
    }
}
```

Cách B: nếu `www` là tên miền phụ của cùng site `edushift.site`, thêm vào đầu file vhost của site đó
(trước khối `server` chính), rồi bỏ `www.edushift.site` khỏi `server_name` của khối chính:

```nginx
server {
    listen 80;
    listen 443 ssl http2;
    server_name www.edushift.site;
    ssl_certificate     /www/server/panel/vhost/cert/edushift.site/fullchain.pem;
    ssl_certificate_key /www/server/panel/vhost/cert/edushift.site/privkey.pem;
    return 301 https://edushift.site$request_uri;
}
```

## 4. Áp dụng và kiểm tra

```sh
nginx -t && nginx -s reload      # hoặc nút Reload trong aaPanel
curl -sI http://www.edushift.site/pricing  | head -n 3
curl -sI https://www.edushift.site/pricing | head -n 3
# Kỳ vọng: HTTP/1.1 301 ... Location: https://edushift.site/pricing
```

Lưu ý: `CORS_ORIGINS` trong `.env` production đã gồm `https://www.edushift.site`; có thể giữ nguyên
hoặc bỏ sau khi chuyển hướng ổn định.
