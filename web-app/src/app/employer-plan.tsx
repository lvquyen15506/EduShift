'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Card, Skeleton } from 'antd';
import { formatVnDate } from '@/components/employer/vnTime';
import { api } from '@/lib/api';
import { formatVnd } from '@/lib/money';

type PlanInfo = {
  plan: { name: string; code: string; post_limit: number | null };
  posts_used: number;
  posts_remaining: number | null;
  free_posts_used: number;
  expires_at: string | null;
  balance: number;
};
export default function EmployerPlan() {
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<PlanInfo>('/api/employer/plan')
      .then(setInfo)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <Card style={{ marginBottom: 24 }} title="Gói đăng ca">
      {error && <Alert type="error" title={error} />}
      {!info && !error && <Skeleton active paragraph={{ rows: 1 }} />}
      {info?.posts_remaining === 0 && (
        <Alert
          type="warning"
          showIcon
          title="Bạn đã dùng hết lượt đăng ca"
          description="Mua thêm lượt để tiếp tục đăng ca. Các ca đang tuyển vẫn hoạt động bình thường."
          action={
            <Link href="/pricing" className="action-button primary">
              Mua thêm lượt
            </Link>
          }
          style={{ marginBottom: 16 }}
        />
      )}
      {info && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <strong>{info.plan.name}</strong>
            <p style={{ margin: '8px 0' }}>
              Đã dùng {info.posts_used} lượt · Còn {info.posts_remaining ?? 'không giới hạn'} lượt
            </p>
            {info.expires_at && <small>Hết hạn {formatVnDate(info.expires_at)}</small>}
          </div>
          <Link href="/wallet" className="plan-card-balance">
            <small>Số dư</small>
            <b>{formatVnd(info.balance)}</b>
          </Link>
          <div className="plan-card-links">
            <Link href="/payments">Lịch sử thanh toán</Link>
            <Link href="/pricing">Xem bảng giá →</Link>
          </div>
        </div>
      )}
    </Card>
  );
}
