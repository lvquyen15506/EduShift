'use client';

import { SUPPORT_EMAIL } from '@/lib/site';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="info-page">
      <h1>Đã xảy ra lỗi</h1>
      <p>Rất tiếc, có sự cố khi hiển thị trang này. Bạn hãy thử lại sau ít phút.</p>
      <p>
        <button type="button" onClick={reset}>
          Thử lại
        </button>
      </p>
      <p>
        Nếu lỗi lặp lại, vui lòng liên hệ <a href={'mailto:' + SUPPORT_EMAIL}>{SUPPORT_EMAIL}</a>.
      </p>
    </main>
  );
}
