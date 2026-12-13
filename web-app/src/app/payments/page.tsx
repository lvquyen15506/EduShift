'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Button, Empty, Skeleton, Tag } from 'antd';
import AppShell from '@/components/AppShell';
import { formatVnDateTime } from '@/components/employer/vnTime';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';

type Payment = {
  id: string;
  order_code: string | null;
  is_mock: boolean;
  kind: 'PLAN' | 'TOPUP';
  paid_with_balance: boolean;
  plan_name: string;
  amount: number;
  status: string;
  created_at: string;
  expires_at: string | null;
  confirmed_at: string | null;
  revoked_at: string | null;
};

const STATUS: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Chờ thanh toán', color: 'orange' },
  SUCCEEDED: { label: 'Thành công', color: 'green' },
  FAILED: { label: 'Thất bại', color: 'red' },
  CANCELLED: { label: 'Đã huỷ', color: 'default' },
  EXPIRED: { label: 'Hết hạn', color: 'default' },
  REVOKED: { label: 'Đã thu hồi', color: 'volcano' },
};
const money = (value: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);

export default function Payments() {
  const [rows, setRows] = useState<Payment[] | null>(() => lastAnswer<Payment[]>('/api/employer/payments'));
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    try {
      setRows(await api<Payment[]>('/api/employer/payments'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được lịch sử mua gói.');
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and on retry
    void load();
  }, [load, attempt]);

  return (
    <AppShell>
      <div className="role-page employer-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">DOANH NGHIỆP / THANH TOÁN</span>
            <h1>Lịch sử thanh toán</h1>
            <p>Các đơn mua gói và nạp số dư của doanh nghiệp bạn.</p>
          </div>
          <div className="heading-actions">
            <Link href="/wallet" className="action-button secondary">
              Số dư
            </Link>
            <Link href="/pricing" className="action-button primary">
              Xem bảng giá
            </Link>
          </div>
        </div>
        {error && (
          <Alert
            type="error"
            title={error}
            style={{ marginBottom: 20 }}
            action={
              <Button
                size="small"
                onClick={() => {
                  setError('');
                  setRows(null);
                  setAttempt((value) => value + 1);
                }}
              >
                Thử lại
              </Button>
            }
          />
        )}
        {!rows ? (
          error ? null : (
            <Skeleton active />
          )
        ) : !rows.length ? (
          <Empty description="Chưa có giao dịch nào">
            <Link href="/pricing">Xem các gói đăng ca →</Link>
          </Empty>
        ) : (
          <div className="payment-list">
            {rows.map((payment) => {
              const status = STATUS[payment.status] ?? { label: payment.status, color: 'default' };
              return (
                <article className="panel payment-item" key={payment.id}>
                  <div>
                    <b>{payment.plan_name}</b>
                    <small>
                      Mã đơn: {payment.order_code ?? '—'}
                      {payment.paid_with_balance
                        ? ' · Trả bằng số dư'
                        : payment.is_mock
                          ? ' · Thanh toán thử nghiệm'
                          : ''}
                    </small>
                  </div>
                  <div>
                    <b>{money(payment.amount)}</b>
                    <Tag color={status.color} style={{ marginTop: 4 }}>
                      {status.label}
                    </Tag>
                  </div>
                  <div>
                    <small>Tạo lúc {formatVnDateTime(payment.created_at)}</small>
                    {payment.confirmed_at && (
                      <small>Thanh toán {formatVnDateTime(payment.confirmed_at)}</small>
                    )}
                    {payment.status === 'PENDING' && payment.expires_at && (
                      <small>Hết hạn {formatVnDateTime(payment.expires_at)}</small>
                    )}
                    {payment.revoked_at && <small>Thu hồi {formatVnDateTime(payment.revoked_at)}</small>}
                  </div>
                  <div>
                    {payment.status === 'PENDING' && (
                      <Link href={'/checkout/' + payment.id} className="candidate-link">
                        Tiếp tục thanh toán
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
