# Hướng dẫn Load Test EduShift API (Locust)

Thư mục này chứa kịch bản kiểm thử tải bằng **Locust** (`locustfile.py`) cho các luồng đọc/khớp ca chính của EduShift API:

1. **Đăng nhập**: `POST /api/auth/login`
2. **Gợi ý & tính điểm khớp ca cho sinh viên**: `GET /api/student/dashboard` và `GET /api/shifts/{id}`
3. **Danh sách ca công khai**: `GET /api/public/shifts?limit=6&offset=0`

## 1. Cài đặt công cụ

`locust` **không** nằm trong `backend/requirements.txt` để giữ image production gọn nhẹ. Cài đặt Locust riêng trên máy chạy test (khuyến nghị dùng virtualenv):

```bash
pip install locust
```

Kiểm tra cài đặt:

```bash
locust --version
```

## 2. Chuẩn bị tài khoản & biến môi trường

Mặc định kịch bản sử dụng tài khoản sinh viên seed (`sv001` / `EduShift123!`). Khi chạy vào môi trường đã deploy (staging/production), đặt biến môi trường trỏ tới tài khoản test hợp lệ trên môi trường đó:

**Linux / macOS / Git Bash:**
```bash
export EDUSHIFT_STUDENT_IDENTIFIER="sv001"
export EDUSHIFT_STUDENT_PASSWORD="EduShift123!"
```

**PowerShell:**
```powershell
$env:EDUSHIFT_STUDENT_IDENTIFIER = "sv001"
$env:EDUSHIFT_STUDENT_PASSWORD = "EduShift123!"
```

> **Lưu ý:** Chỉ chạy kiểm thử tải với tài khoản test trên môi trường staging hoặc khi đã có sự đồng ý vận hành, tránh làm ảnh hưởng người dùng thật.

## 3. Cách chạy đối với API đã deploy

### Cách A: Chế độ giao diện Web (theo dõi trực quan)

```bash
locust -f backend/loadtest/locustfile.py --host https://api.edushift.site
```

Sau đó mở trình duyệt tại `http://localhost:8089`, nhập số lượng người dùng đồng thời (**Number of users**) và tốc độ tăng tải (**Spawn rate**), rồi bấm **Start**.

### Cách B: Chế độ Headless (tự động xuất báo cáo CSV & HTML)

Ví dụ mô phỏng **50 người dùng đồng thời**, tăng **5 user/giây**, chạy trong **2 phút**:

```bash
mkdir -p backend/loadtest/results
locust -f backend/loadtest/locustfile.py \
  --host https://api.edushift.site \
  --headless \
  -u 50 \
  -r 5 \
  -t 2m \
  --csv backend/loadtest/results/run_50u \
  --html backend/loadtest/results/report_50u.html
```

Có thể thử tăng dần các mức tải (ví dụ: `20`, `50`, `100` users) để quan sát ngưỡng chịu tải và điểm bão hòa.

## 4. Chỉ số cần ghi nhận sau mỗi lần chạy

Sau khi kết thúc bài test, mở tab **Statistics** trên UI hoặc file `*_stats.csv` / `report_*.html` để ghi lại đầy đủ:

1. **p95 response time (ms)**: Độ trễ phân vị thứ 95 (`95%` / `95%ile`) cho từng endpoint (`POST /api/auth/login`, `GET /api/student/dashboard`, `GET /api/shifts/{id}`, `GET /api/public/shifts`) và dòng `Aggregated`.
2. **Error rate (%)**: Tỷ lệ request lỗi = `(Failures / Requests) * 100%` (ghi rõ loại lỗi nếu có: 4xx, 5xx, timeout).
3. **Throughput (RPS)**: Số request/giây đạt được ổn định.
4. **Thông số máy (Machine specs)**:
   - **Máy chủ API & Database**: Nhà cung cấp/VPS, số vCPU, RAM, loại ổ đĩa (SSD/NVMe), số worker FastAPI/Uvicorn, phiên bản PostgreSQL, khu vực datacenter.
   - **Máy chạy Locust**: CPU, RAM, OS, băng thông mạng và vị trí địa lý so với server API.

### Mẫu bảng ghi nhận kết quả

| Mốc chạy | Số VU / Spawn rate | Thời lượng | p95 tổng hợp (ms) | p95 `/api/student/dashboard` (ms) | p95 `/api/public/shifts` (ms) | Error rate (%) | RPS | Machine specs (API + DB / Load generator) |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Run 1 | 20 / 5s | 2m | ... | ... | ... | ... | ... | API: ... vCPU, ... GB RAM; DB: ...; Client: ... |
| Run 2 | 50 / 5s | 2m | ... | ... | ... | ... | ... | API: ... vCPU, ... GB RAM; DB: ...; Client: ... |
| Run 3 | 100 / 10s | 2m | ... | ... | ... | ... | ... | API: ... vCPU, ... GB RAM; DB: ...; Client: ... |
