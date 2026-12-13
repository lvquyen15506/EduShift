'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Alert, Button, Empty, InputNumber, Skeleton } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, WalletOutlined } from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import { formatVnDateTime } from '@/components/employer/vnTime';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import { formatVnd } from '@/lib/money';

type Entry = {
  id: string;
  kind: string;
  label: string;
  amount: number;
  balance_after: number;
  note: string | null;
  created_at: string;
};
type Wallet = { balance: number; topup_min: number; topup_max: number; transactions: Entry[] };

const PRESETS = [50_000, 100_000, 200_000, 500_000, 1_000_000];

export default function WalletPage() {
  const router = useRouter();
  const [data, setData] = useState<Wallet | null>(() => lastAnswer<Wallet>('/api/employer/wallet'));
  const [error, setError] = useState('');
  const [amount, setAmount] = useState<number | null>(100_000);
  const [paying, setPaying] = useState(false);
  const [paymentsReady, setPaymentsReady] = useState(true);

  const load = useCallback(async () => {
    try {
      setData(await api<Wallet>('/api/employer/wallet'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được số dư.');
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    void load();
    api<{ available: boolean }>('/api/payments/config')
      .then((value) => setPaymentsReady(value.available))
      .catch(() => setPaymentsReady(false));
  }, [load]);

  const min = data?.topup_min ?? 10_000;
  const max = data?.topup_max ?? 50_000_000;
  const valid = amount !== null && amount >= min && amount <= max && amount % 1000 === 0;

  async function topUp() {
    if (!valid) return;
    setPaying(true);
    setError('');
    try {
      const order = await api<{ checkout_url: string }>('/api/employer/wallet/topup', {
        method: 'POST',
        body: JSON.stringify({ amount }),
      });
      router.push(order.checkout_url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tạo được đơn nạp tiền.');
      setPaying(false);
    }
  }

  return (
    <AppShell>
      <div className="role-page employer-page wallet-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">DOANH NGHIỆP / SỐ DƯ</span>
            <h1>Số dư tài khoản</h1>
            <p>Nạp tiền một lần, sau đó mua gói đăng ca chỉ với một cú bấm.</p>
          </div>
          <Link href="/payments" className="action-button secondary">
            Lịch sử thanh toán
          </Link>
        </div>
        {error && <Alert type="error" title={error} style={{ marginBottom: 20 }} />}
        {!data && !error && <Skeleton active />}
        {data && (
          <div className="wallet-grid">
            <section className="wallet-balance" aria-label="Số dư hiện tại">
              <span className="wallet-balance-icon">
                <WalletOutlined />
              </span>
              <small>Số dư hiện tại</small>
              <strong data-testid="wallet-balance">{formatVnd(data.balance)}</strong>
              <p>Dùng để mua gói đăng ca trên EduShift. Số dư không rút ra tiền mặt.</p>
              <Link href="/pricing" className="wallet-balance-link">
                Mua gói bằng số dư →
              </Link>
            </section>
            <section className="panel wallet-topup" aria-label="Nạp tiền">
              <h2>Nạp tiền</h2>
              <div className="wallet-presets" role="group" aria-label="Chọn nhanh số tiền">
                {PRESETS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={amount === value ? 'is-active' : ''}
                    aria-pressed={amount === value}
                    onClick={() => setAmount(value)}
                  >
                    {formatVnd(value)}
                  </button>
                ))}
              </div>
              <label className="wallet-amount">
                <span>Hoặc nhập số tiền</span>
                <InputNumber<number>
                  aria-label="Số tiền nạp"
                  value={amount}
                  min={0}
                  max={max}
                  step={10_000}
                  style={{ width: '100%' }}
                  size="large"
                  formatter={(value) => (value ? Number(value).toLocaleString('vi-VN') : '')}
                  parser={(value) => Number((value ?? '').replace(/\D/g, '')) || 0}
                  suffix="₫"
                  onChange={(value) => setAmount(value)}
                />
                <small className={amount !== null && !valid ? 'is-error' : ''}>
                  Tối thiểu {formatVnd(min)}, tối đa {formatVnd(max)}, chẵn nghìn đồng.
                </small>
              </label>
              <Button
                type="primary"
                size="large"
                block
                loading={paying}
                disabled={!valid || !paymentsReady}
                onClick={() => void topUp()}
              >
                {paymentsReady ? `Nạp ${valid ? formatVnd(amount) : ''}` : 'Thanh toán chưa mở'}
              </Button>
            </section>
            <section className="panel wallet-history" aria-label="Biến động số dư">
              <h2>Biến động số dư</h2>
              {!data.transactions.length ? (
                <Empty description="Chưa có giao dịch nào" />
              ) : (
                <ul>
                  {data.transactions.map((entry) => (
                    <li key={entry.id}>
                      <span className={'wallet-entry-icon ' + (entry.amount > 0 ? 'is-in' : 'is-out')}>
                        {entry.amount > 0 ? <ArrowDownOutlined /> : <ArrowUpOutlined />}
                      </span>
                      <div>
                        <b>{entry.label}</b>
                        <small>
                          {formatVnDateTime(entry.created_at)}
                          {entry.note ? ' · ' + entry.note : ''}
                        </small>
                      </div>
                      <div className="wallet-entry-amount">
                        <b className={entry.amount > 0 ? 'is-in' : 'is-out'}>
                          {entry.amount > 0 ? '+' : '−'}
                          {formatVnd(Math.abs(entry.amount))}
                        </b>
                        <small>Số dư {formatVnd(entry.balance_after)}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
