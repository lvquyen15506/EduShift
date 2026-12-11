'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert } from 'antd';
import { api } from '@/lib/api';

type Me = { profile?: { is_verified?: boolean } | null };

/**
 * True only when the server says this employer still waits for approval. Checked again when the
 * employer comes back to the tab, so a form left open unlocks without a reload.
 */
export function useAwaitingVerification(enabled = true): boolean {
  const [awaiting, setAwaiting] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const check = () =>
      api<Me>('/api/auth/me')
        .then((me) => {
          if (!cancelled) setAwaiting(me.profile?.is_verified === false);
        })
        .catch(() => {}); // the server refuses the post anyway
    void check();
    window.addEventListener('focus', check);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', check);
    };
  }, [enabled]);
  return awaiting;
}

export default function VerificationNotice() {
  return (
    <Alert
      type="warning"
      showIcon
      title="Tài khoản đang chờ duyệt"
      description={
        <>
          Quản trị viên EduShift cần xác minh doanh nghiệp trước khi bạn đăng ca. Hãy kiểm tra{' '}
          <Link href="/profile">mã số thuế trong hồ sơ</Link>; thiếu mã này thì chưa thể duyệt. Bạn sẽ nhận
          thông báo khi được duyệt.
        </>
      }
      style={{ marginBottom: 20 }}
    />
  );
}
