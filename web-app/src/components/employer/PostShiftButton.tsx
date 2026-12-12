'use client';

import Link from 'next/link';
import { PlusOutlined, ShoppingOutlined } from '@ant-design/icons';
import { usePostQuota } from './postQuota';

/** "Đăng ca mới", or "Mua thêm lượt" once the employer has no posts left, so the button never leads to a refusal. */
export default function PostShiftButton() {
  const { quota } = usePostQuota(true);
  if (quota.status === 'ready' && quota.remaining === 0)
    return (
      <Link href="/pricing" className="action-button primary">
        <ShoppingOutlined /> Mua thêm lượt
      </Link>
    );
  return (
    <Link href="/shifts/new" className="action-button primary">
      <PlusOutlined /> Đăng ca mới
    </Link>
  );
}
