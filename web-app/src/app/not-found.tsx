import Link from 'next/link';
import { SUPPORT_EMAIL } from '@/lib/site';

export default function NotFound() {
  return (
    <main className="info-page">
      <h1>Không tìm thấy trang</h1>
      <p>Trang bạn mở không tồn tại hoặc đã được di chuyển.</p>
      <p>
        <Link href="/">Về trang chủ</Link>
      </p>
      <p>
        Cần hỗ trợ? Liên hệ <a href={'mailto:' + SUPPORT_EMAIL}>{SUPPORT_EMAIL}</a>.
      </p>
    </main>
  );
}
