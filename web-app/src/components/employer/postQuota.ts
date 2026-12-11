'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';

/** `remaining` null means unlimited. While unknown, posting stays allowed: the server decides. */
export type PostQuota =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; remaining: number | null };

/** How many posts are lacking to post `count` shifts; 0 when enough, unlimited or unknown. */
export function missingPosts(quota: PostQuota, count: number): number {
  if (quota.status !== 'ready' || quota.remaining === null) return 0;
  return Math.max(count - quota.remaining, 0);
}

export function describeQuota(quota: PostQuota, count: number): string {
  if (quota.status === 'loading') return 'Đang kiểm tra số lượt đăng còn lại...';
  if (quota.status === 'error')
    return 'Chưa tải được số lượt đăng còn lại. Bạn vẫn có thể đăng, hệ thống sẽ kiểm tra khi gửi.';
  const { remaining } = quota;
  if (remaining === null)
    return count ? `Sẽ dùng ${count} lượt, gói không giới hạn lượt đăng` : 'Gói không giới hạn lượt đăng';
  const missing = missingPosts(quota, count);
  if (missing) return `Cần ${count} lượt nhưng gói hiện tại chỉ còn ${remaining}, thiếu ${missing} lượt`;
  return count ? `Sẽ dùng ${count} lượt, còn lại ${remaining - count}` : `Gói hiện tại còn ${remaining} lượt`;
}

/** The employer's remaining posts, refreshed when they come back from another tab (e.g. after buying). */
export function usePostQuota(enabled: boolean): { quota: PostQuota; reload: () => void } {
  const [quota, setQuota] = useState<PostQuota>({ status: 'loading' });

  const reload = useCallback(() => {
    if (!enabled) return;
    api<{ posts_remaining: number | null }>('/api/employer/plan')
      .then((plan) => setQuota({ status: 'ready', remaining: plan.posts_remaining }))
      .catch(() => setQuota({ status: 'error' }));
  }, [enabled]);

  useEffect(() => {
    reload();
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  return { quota, reload };
}
