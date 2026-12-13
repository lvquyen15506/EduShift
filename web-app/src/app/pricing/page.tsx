'use client';
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Alert, Button, Empty, Modal, Skeleton, message } from 'antd';
import { CheckOutlined, HistoryOutlined, WalletOutlined } from '@ant-design/icons';
import { BrandLogo } from '@/components/Branding';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import { getStoredUser } from '@/lib/auth';
import AppShell from '@/components/AppShell';
import { formatVnd } from '@/lib/money';

type Plan = {
  id: string;
  code: string;
  name: string;
  price: number;
  post_limit: number;
  duration_days: number | null;
  description: string;
};
const subscribeStorage = (onChange: () => void) => {
  window.addEventListener('storage', onChange);
  window.addEventListener('edushift-account-updated', onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener('edushift-account-updated', onChange);
  };
};
const readStoredRole = (): string | null => getStoredUser()?.role || null;
const money = formatVnd;
type Current = {
  plan: { code: string; name: string };
  posts_remaining: number | null;
  balance: number;
};
export default function Pricing() {
  const router = useRouter();
  const [plans, setPlans] = useState<Plan[] | null>(() => lastAnswer<Plan[]>('/api/plans'));
  const [error, setError] = useState('');
  const [buying, setBuying] = useState<string | null>(null);
  const [paymentsReady, setPaymentsReady] = useState(false);
  // Server snapshot is null, so the first client render matches the server HTML.
  const shellRole = useSyncExternalStore(subscribeStorage, readStoredRole, () => null);
  // The employer's current plan: marks its card and stops sending an employer with no posts left
  // back to the shift form.
  const [current, setCurrent] = useState<Current | null>(() => lastAnswer<Current>('/api/employer/plan'));
  const [msg, msgHolder] = message.useMessage();
  const [modal, modalHolder] = Modal.useModal();
  const postsExhausted = current?.posts_remaining === 0;
  const isEmployer = shellRole === 'EMPLOYER';
  useEffect(() => {
    if (shellRole !== 'EMPLOYER') return;
    api<Current>('/api/employer/plan')
      .then(setCurrent)
      .catch(() => setCurrent(null));
  }, [shellRole]);
  useEffect(() => {
    api<Plan[]>('/api/plans')
      .then(setPlans)
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    api<{ available: boolean }>('/api/payments/config')
      .then((value) => setPaymentsReady(value.available))
      .catch(() => setPaymentsReady(false));
  }, []);
  async function buy(plan: Plan) {
    if (!getStoredUser()) {
      router.push('/login?next=' + encodeURIComponent('/pricing'));
      return;
    }
    setError('');
    setBuying(plan.id);
    try {
      const order = await api<{ checkout_url: string }>('/api/employer/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan_id: plan.id }),
      });
      router.push(order.checkout_url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể tạo đơn hàng');
      setBuying(null);
    }
  }
  function buyWithBalance(plan: Plan) {
    if (!current) return;
    modal.confirm({
      title: `Mua ${plan.name} bằng số dư?`,
      content: (
        <p>
          Trừ <b>{money(plan.price)}</b> từ số dư. Số dư còn lại: <b>{money(current.balance - plan.price)}</b>
          . Gói được kích hoạt ngay.
        </p>
      ),
      okText: 'Mua ngay',
      cancelText: 'Để sau',
      onOk: async () => {
        setError('');
        setBuying(plan.id);
        try {
          const result = await api<{ plan: Current }>('/api/employer/checkout/balance', {
            method: 'POST',
            body: JSON.stringify({ plan_id: plan.id }),
          });
          setCurrent(result.plan);
          msg.success(`Đã kích hoạt ${plan.name}`);
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Không thể mua gói');
        } finally {
          setBuying(null);
        }
      },
    });
  }
  // The first paid plan is the one we point businesses to, as on the landing page.
  const featuredId = plans?.find((plan) => plan.price > 0)?.id;
  const perPost = (plan: Plan) =>
    plan.price ? money(Math.round(plan.price / Math.max(plan.post_limit, 1))) : null;
  const content = (
    <div className="pricing-page">
      {msgHolder}
      {modalHolder}
      <div className="pricing-hero">
        <span className="eyebrow">GÓI ĐĂNG CA</span>
        <h1>Bảng giá đăng ca</h1>
        <p>Trả theo lượt đăng, không phí ẩn. Gói đã mua giữ nguyên điều kiện lúc mua.</p>
        {shellRole === 'EMPLOYER' && (
          <div className="pricing-hero-actions">
            {current && (
              <span className="pricing-balance">
                <WalletOutlined /> Số dư: {money(current.balance)} · <Link href="/wallet">Nạp tiền</Link>
              </span>
            )}
            {current && (
              <span className="pricing-current">
                Gói hiện tại: <b>{current.plan.name}</b>
                {current.posts_remaining !== null && <> · còn {current.posts_remaining} lượt</>}
              </span>
            )}
            <Link href="/payments" className="action-button secondary">
              <HistoryOutlined /> Lịch sử thanh toán
            </Link>
          </div>
        )}
      </div>
      {error && <Alert type="error" title={error} style={{ marginBottom: 20 }} />}
      {!plans && !error && <Skeleton active />}
      {plans?.length === 0 && <Empty description="Chưa có gói đang bán" />}
      {postsExhausted && plans && !plans.some((plan) => plan.code !== 'FREE') && (
        <Alert
          type="info"
          showIcon
          title="Hiện chưa mở bán gói trả phí"
          description={
            <>
              Bạn đã dùng hết lượt miễn phí. Hãy <Link href="/support">liên hệ EduShift</Link> để được thêm
              lượt đăng ca.
            </>
          }
          style={{ marginBottom: 20 }}
        />
      )}
      <div className="pricing-grid" style={{ '--plans': plans?.length || 1 } as CSSProperties}>
        {plans?.map((plan) => {
          const featured = plan.id === featuredId;
          const isCurrent = current?.plan.code === plan.code;
          const description =
            plan.description && plan.description.trim().toLowerCase() !== plan.name.trim().toLowerCase()
              ? plan.description
              : null;
          return (
            <article
              key={plan.id}
              className={'pricing-card' + (featured ? ' is-featured' : '') + (isCurrent ? ' is-current' : '')}
            >
              <div className="pricing-card-top">
                <h2>{plan.name}</h2>
                {isCurrent ? (
                  <span className="pricing-badge is-current">Đang dùng</span>
                ) : (
                  featured && <span className="pricing-badge">Đề xuất</span>
                )}
              </div>
              <div className="pricing-price">
                {plan.price ? money(plan.price) : '0 ₫'}
                <small>{plan.duration_days ? ` / ${plan.duration_days} ngày` : ' trọn đời'}</small>
              </div>
              {description && <p className="pricing-description">{description}</p>}
              <ul className="pricing-features">
                <li>
                  <CheckOutlined /> <b>{plan.post_limit}</b> lượt đăng ca
                </li>
                <li>
                  <CheckOutlined />{' '}
                  {plan.duration_days ? `Dùng trong ${plan.duration_days} ngày` : 'Không giới hạn thời gian'}
                </li>
                <li>
                  <CheckOutlined /> {perPost(plan) ? <>Chỉ {perPost(plan)} mỗi ca</> : 'Không mất phí'}
                </li>
                <li>
                  <CheckOutlined /> Gợi ý sinh viên rảnh đúng giờ ca
                </li>
              </ul>
              {plan.code === 'FREE' && postsExhausted ? (
                <span className="pricing-button pricing-button-secondary" aria-disabled="true">
                  Đã dùng hết lượt đăng ca
                </span>
              ) : plan.code === 'FREE' ? (
                <Link
                  className="pricing-button pricing-button-secondary"
                  href={shellRole === 'EMPLOYER' ? '/shifts/new' : '/register?role=employer'}
                >
                  {shellRole === 'EMPLOYER' ? 'Đăng ca mới' : 'Bắt đầu miễn phí'} <span>→</span>
                </Link>
              ) : isEmployer && current && current.balance >= plan.price ? (
                <div className="pricing-card-actions">
                  <Button
                    className="pricing-button"
                    type="primary"
                    icon={<WalletOutlined />}
                    loading={buying === plan.id}
                    disabled={Boolean(buying)}
                    onClick={() => buyWithBalance(plan)}
                  >
                    Mua bằng số dư
                  </Button>
                  {paymentsReady && (
                    <button
                      type="button"
                      className="pricing-alt"
                      disabled={Boolean(buying)}
                      onClick={() => void buy(plan)}
                    >
                      hoặc thanh toán online
                    </button>
                  )}
                </div>
              ) : (
                <div className="pricing-card-actions">
                  <Button
                    className="pricing-button"
                    type="primary"
                    loading={buying === plan.id}
                    disabled={Boolean(buying) || !paymentsReady}
                    onClick={() => void buy(plan)}
                  >
                    {paymentsReady ? 'Mua gói ngay' : 'Thanh toán chưa mở'} <span>→</span>
                  </Button>
                  {isEmployer && current && (
                    <Link className="pricing-alt" href="/wallet">
                      Nạp thêm {money(plan.price - current.balance)} để mua bằng số dư
                    </Link>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
      <p className="pricing-footnote">
        Lượt chỉ bị trừ khi ca được đăng. Cần nhiều lượt hơn? <Link href="/support">Liên hệ EduShift</Link>.
      </p>
    </div>
  );
  if (shellRole) return <AppShell>{content}</AppShell>;
  return (
    <main className="pricing-public-shell">
      <header className="pricing-public-bar">
        <Link href="/" className="brand" aria-label="Về trang chủ EduShift">
          <BrandLogo />
        </Link>
        <nav>
          <Link href="/login">Đăng nhập</Link>
          <Link href="/register?role=employer" className="action-button primary">
            Đăng ký doanh nghiệp
          </Link>
        </nav>
      </header>
      {content}
    </main>
  );
}
