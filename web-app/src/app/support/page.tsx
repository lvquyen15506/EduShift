import Link from 'next/link';
import { SUPPORT_EMAIL } from '@/lib/site';

export default function Support() {
  return (
    <main className="info-page">
      <Link href="/">← Trang chủ</Link>
      <h1>Hỗ trợ EduShift</h1>
      <p>
        Nếu bạn không đăng nhập được, hãy dùng chức năng đặt lại mật khẩu. Nếu gặp vấn đề với ca làm hoặc tài
        khoản, hãy ghi lại mã ca, thời điểm và mô tả ngắn để bộ phận hỗ trợ kiểm tra.
      </p>
      <p>
        <Link href="/forgot-password">Đặt lại mật khẩu</Link> · <Link href="/pricing">Xem bảng giá</Link>
      </p>
      <p>
        Liên hệ: <a href={'mailto:' + SUPPORT_EMAIL}>{SUPPORT_EMAIL}</a>
      </p>
      <p>
        Yêu cầu về dữ liệu cá nhân (truy cập, chỉnh sửa, xoá) cũng có thể gửi tới email này; bạn có thể tự tải
        hoặc xoá dữ liệu tại Hồ sơ cá nhân. Xem <Link href="/privacy">Chính sách quyền riêng tư</Link> và{' '}
        <Link href="/terms">Điều khoản sử dụng</Link>.
      </p>
    </main>
  );
}
