import Link from 'next/link';
import { LEGAL_EFFECTIVE_DATE, SUPPORT_EMAIL } from '@/lib/site';

export function SupportMail() {
  return <a href={'mailto:' + SUPPORT_EMAIL}>{SUPPORT_EMAIL}</a>;
}

export default function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="info-page">
      <Link href="/">← Trang chủ</Link>
      <h1>{title}</h1>
      <p className="info-meta">Có hiệu lực từ ngày {LEGAL_EFFECTIVE_DATE}</p>
      {children}
      <footer className="info-footer">
        <nav aria-label="Pháp lý và hỗ trợ">
          <Link href="/terms">Điều khoản sử dụng</Link> ·{' '}
          <Link href="/privacy">Chính sách quyền riêng tư</Link> · <Link href="/support">Hỗ trợ</Link>
        </nav>
        <p>
          Liên hệ: <SupportMail />
        </p>
      </footer>
    </main>
  );
}
