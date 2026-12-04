import Link from 'next/link';
export default function Privacy() {
  return (
    <main className="info-page">
      <Link href="/">← Trang chủ</Link>
      <span className="info-draft">DỰ THẢO · CHỜ CHỦ DỰ ÁN DUYỆT</span>
      <h1>Chính sách riêng tư</h1>
      <p>
        EduShift lưu thông tin tài khoản, hồ sơ sinh viên hoặc doanh nghiệp, ca làm, đơn ứng tuyển, lịch học
        do người dùng cung cấp và thông báo để vận hành dịch vụ.
      </p>
      <h2>Mục đích sử dụng</h2>
      <p>
        Lịch, kỹ năng và vị trí tự nguyện được dùng để gợi ý ca phù hợp. Doanh nghiệp chỉ thấy thông tin ứng
        viên cần thiết cho tuyển ca. Trang ca công khai không hiển thị lịch cá nhân hoặc thông tin ứng viên.
      </p>
      <h2>Bảo mật tài khoản</h2>
      <p>
        Email được dùng để xác minh đăng ký và đặt lại mật khẩu. Mã OTP được gửi bằng mẫu bảo mật cố định,
        không do admin tùy chỉnh. Trình duyệt lưu phiên đăng nhập để gọi API.
      </p>
      <h2>Lưu giữ và hỗ trợ</h2>
      <p>
        Lịch sử ca, đơn ứng tuyển và giao dịch có thể được giữ khi tài khoản bị xóa mềm để phục vụ đối soát.
        Người dùng có thể liên hệ qua <Link href="/support">trang hỗ trợ</Link> để hỏi về dữ liệu của mình.
      </p>
      <p>Văn bản này là dự thảo để chủ dự án rà soát trước khi công bố chính thức.</p>
    </main>
  );
}
