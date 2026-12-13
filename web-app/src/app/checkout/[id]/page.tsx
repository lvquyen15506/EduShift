'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Alert, Button, Card, Radio, Result, Skeleton } from 'antd';
import { api } from '@/lib/api';
import AppShell from '@/components/AppShell';

type Payment = {
  id: string;
  order_code: string | null;
  is_mock: boolean;
  kind: 'PLAN' | 'TOPUP';
  plan_name: string;
  amount: number;
  post_limit: number;
  duration_days: number;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'EXPIRED';
  method: string | null;
  expires_at: string | null;
};
type Method = 'QR' | 'CARD' | 'WALLET';
type Outcome = 'SUCCESS' | 'FAILED' | 'CANCELLED';

const money = (value: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);
// The API returns naive UTC timestamps; make the timezone explicit before parsing.
const parseUtc = (value: string) =>
  new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : value + 'Z').getTime();
const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** Decorative pseudo-QR derived from the order code. It encodes nothing. */
function FakeQr({ seed }: { seed: string }) {
  const size = 21;
  let state = 0;
  for (const ch of seed) state = (state * 31 + ch.charCodeAt(0)) >>> 0;
  const cells: boolean[] = [];
  for (let i = 0; i < size * size; i += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    cells.push((state >>> 24) % 2 === 0);
  }
  const finder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);
  const finderOn = (x: number, y: number) => {
    const lx = x >= size - 7 ? x - (size - 7) : x;
    const ly = y >= size - 7 ? y - (size - 7) : y;
    const edge = lx === 0 || lx === 6 || ly === 0 || ly === 6;
    const core = lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4;
    return edge || core;
  };
  return (
    <svg
      role="img"
      aria-label="Mã QR mô phỏng"
      viewBox={`0 0 ${size} ${size}`}
      width={176}
      height={176}
      style={{ background: '#fff', padding: 8, border: '1px solid #d9d9d9', borderRadius: 8 }}
    >
      {cells.map((on, i) => {
        const x = i % size;
        const y = Math.floor(i / size);
        const filled = finder(x, y) ? finderOn(x, y) : on;
        return filled ? <rect key={i} x={x} y={y} width={1} height={1} fill="#111" /> : null;
      })}
    </svg>
  );
}

const RESULTS: Record<
  Exclude<Payment['status'], 'PENDING'>,
  { status: 'success' | 'error' | 'info' | 'warning'; title: string; text: string }
> = {
  SUCCEEDED: {
    status: 'success',
    title: 'Thanh toán thành công',
    text: 'Gói đăng ca đã được kích hoạt. Đây là giao dịch thử nghiệm, không trừ tiền.',
  },
  FAILED: {
    status: 'error',
    title: 'Thanh toán thất bại',
    text: 'Giao dịch không thành công. Bạn có thể quay lại bảng giá và tạo đơn mới.',
  },
  CANCELLED: {
    status: 'info',
    title: 'Đã huỷ thanh toán',
    text: 'Đơn hàng đã được huỷ, không có khoản nào bị trừ.',
  },
  EXPIRED: {
    status: 'warning',
    title: 'Đơn hàng đã hết hạn',
    text: 'Đơn chỉ có hiệu lực trong 15 phút. Vui lòng tạo đơn mới từ bảng giá.',
  },
};

export default function Checkout() {
  const params = useParams<{ id: string }>();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [method, setMethod] = useState<Method>('QR');
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    api<Payment>('/api/employer/payments/' + params.id)
      .then(setPayment)
      .catch((e) => setError(e.message));
  }, [params.id]);
  const pending = payment?.status === 'PENDING';
  const expiresAt = payment?.expires_at ? parseUtc(payment.expires_at) : null;
  useEffect(() => {
    if (!pending) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [pending]);
  const remaining = expiresAt !== null && now !== null ? expiresAt - now : null;
  const timedOut = remaining !== null && remaining <= 0;
  useEffect(() => {
    // Let the server confirm expiry so the page shows the real state.
    if (!timedOut) return;
    api<Payment>('/api/employer/payments/' + params.id)
      .then(setPayment)
      .catch((e) => setError(e.message));
  }, [timedOut, params.id]);
  async function finish(outcome: Outcome) {
    setSaving(true);
    setError('');
    try {
      await api('/api/payments/mock/' + params.id + '/complete', {
        method: 'POST',
        body: JSON.stringify({ outcome, method }),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể xử lý giao dịch');
    }
    try {
      setPayment(await api<Payment>('/api/employer/payments/' + params.id));
    } catch {
      // Keep the previous state; the error above explains what happened.
    } finally {
      setSaving(false);
    }
  }
  const isTopup = payment?.kind === 'TOPUP';
  const baseResult = payment && payment.status !== 'PENDING' ? RESULTS[payment.status] : null;
  const result =
    baseResult && isTopup && payment?.status === 'SUCCEEDED'
      ? {
          ...baseResult,
          title: 'Nạp tiền thành công',
          text: `Đã cộng ${money(payment.amount)} vào số dư. Đây là giao dịch thử nghiệm, không trừ tiền.`,
        }
      : baseResult && isTopup
        ? { ...baseResult, text: baseResult.text.replace('bảng giá', 'trang số dư') }
        : baseResult;
  const content = (
    <div className="checkout-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">{isTopup ? 'SỐ DƯ / NẠP TIỀN' : 'GÓI ĐĂNG CA / THANH TOÁN'}</span>
          <h1>Cổng thanh toán</h1>
          <p>Xác nhận đơn hàng và chọn phương thức thanh toán.</p>
        </div>
        <Link className="pricing-back" href={isTopup ? '/wallet' : '/pricing'}>
          {isTopup ? '← Số dư' : '← Bảng giá'}
        </Link>
      </div>
      <Alert
        type="warning"
        showIcon
        title="Thanh toán thử nghiệm – không trừ tiền"
        description="Đây là cổng thanh toán giả lập. Mọi thao tác chỉ ghi nhận trạng thái đơn hàng, không có giao dịch tiền thật."
        style={{ marginBottom: 20 }}
      />
      {error && <Alert type="error" title={error} style={{ marginBottom: 20 }} />}
      {!payment && !error && <Skeleton active />}
      {payment && (
        <Card className="checkout-card" title={payment.plan_name}>
          <p>
            Mã đơn hàng: <strong>{payment.order_code ?? payment.id}</strong>
          </p>
          <p>
            Số tiền: <strong>{money(payment.amount)}</strong>
          </p>
          {isTopup ? (
            <p>Số tiền được cộng vào số dư ngay khi thanh toán thành công.</p>
          ) : (
            <p>
              {payment.post_limit} lượt đăng ca / {payment.duration_days} ngày
            </p>
          )}
          {pending && (
            <>
              <p>
                Thời gian còn lại: <strong>{remaining === null ? '--:--' : clock(remaining)}</strong>
              </p>
              <Radio.Group
                value={method}
                onChange={(e) => setMethod(e.target.value as Method)}
                style={{ marginBottom: 16 }}
                options={[
                  { label: 'Mã QR', value: 'QR' },
                  { label: 'Thẻ', value: 'CARD' },
                  { label: 'Ví điện tử', value: 'WALLET' },
                ]}
              />
              <div style={{ marginBottom: 16 }}>
                {method === 'QR' && (
                  <div>
                    <FakeQr seed={payment.order_code ?? payment.id} />
                    <p>Quét mã bằng ứng dụng ngân hàng (mô phỏng).</p>
                  </div>
                )}
                {method === 'CARD' && (
                  <p>Thanh toán bằng thẻ nội địa / quốc tế (mô phỏng, không nhập số thẻ).</p>
                )}
                {method === 'WALLET' && <p>Thanh toán bằng ví điện tử (mô phỏng).</p>}
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <Button
                  type="primary"
                  loading={saving}
                  disabled={timedOut}
                  onClick={() => void finish('SUCCESS')}
                >
                  Thanh toán thành công
                </Button>
                <Button danger disabled={saving || timedOut} onClick={() => void finish('FAILED')}>
                  Thanh toán thất bại
                </Button>
                <Button disabled={saving} onClick={() => void finish('CANCELLED')}>
                  Huỷ
                </Button>
              </div>
            </>
          )}
          {result && (
            <Result
              status={result.status}
              title={result.title}
              subTitle={result.text}
              extra={
                isTopup ? (
                  <Link href={payment.status === 'SUCCEEDED' ? '/pricing' : '/wallet'}>
                    {payment.status === 'SUCCEEDED' ? 'Mua gói bằng số dư →' : 'Về trang số dư →'}
                  </Link>
                ) : payment.status === 'SUCCEEDED' ? (
                  <Link href="/shifts/new">Đăng ca mới →</Link>
                ) : (
                  <Link href="/pricing">Về bảng giá →</Link>
                )
              }
            />
          )}
        </Card>
      )}
    </div>
  );
  return <AppShell>{content}</AppShell>;
}
