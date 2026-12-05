import Link from 'next/link';
export default function Terms() {
  return (
    <main className="info-page">
      <Link href="/">← Trang chủ</Link>
      <span className="info-draft">DỰ THẢO · CHỜ CHỦ DỰ ÁN DUYỆT</span>
      <h1>Điều khoản sử dụng</h1>
      <p>
        EduShift kết nối sinh viên với doanh nghiệp đăng ca làm việc. Người dùng cần cung cấp thông tin đúng,
        bảo vệ tài khoản và chỉ đăng nội dung liên quan đến việc làm hợp pháp.
      </p>
      <h2>Doanh nghiệp</h2>
      <p>
        Doanh nghiệp cần được xác minh trước khi đăng ca. Thông tin ca, thời gian, địa điểm, số người và mức
        lương phải chính xác. Ca đã đăng vẫn có thể được quản lý khi gói hết lượt hoặc hết hạn.
      </p>
      <h2>Sinh viên</h2>
      <p>
        Sinh viên tự quyết định ứng tuyển hoặc nhận lời mời. Lịch học, kỹ năng và vị trí tự nguyện được dùng
        để gợi ý ca phù hợp.
      </p>
      <h2>Gói đăng ca</h2>
      <p>
        Gói Free có 5 lượt đăng ca tổng cộng. Gói trả phí áp dụng giá, hạn mức và thời hạn hiển thị khi đặt
        mua; chỉ có hiệu lực sau khi thanh toán được xác nhận. Việc thanh toán thật chỉ mở khi cổng thanh toán
        và điều khoản thương mại được cấu hình.
      </p>
      <p>Văn bản này là dự thảo để chủ dự án rà soát trước khi công bố chính thức.</p>
    </main>
  );
}
