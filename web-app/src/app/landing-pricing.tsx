'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

type Plan = {
  id: string;
  code: string;
  name: string;
  price: number;
  post_limit: number;
  duration_days: number | null;
  description: string;
};
const money = (value: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);
export default function LandingPricing() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api<Plan[]>('/api/plans')
      .then(setPlans)
      .catch(() => setError(true));
  }, []);
  // The first paid plan is the one we point businesses to.
  const featuredId = plans?.slice(0, 3).find((plan) => plan.price > 0)?.id;
  return (
    <section className="landing-section landing-pricing" id="bang-gia">
      <div className="landing-section-head">
        <div>
          <span className="landing-label">BẢNG GIÁ</span>
          <h2>Gói đăng ca rõ ràng.</h2>
        </div>
        <p>
          Bắt đầu với 5 lượt Free tổng cộng. Gói trả phí do EduShift cấu hình và hiển thị theo giá hiện hành.
        </p>
      </div>
      {!plans && !error && <p role="status">Đang tải bảng giá…</p>}
      {error && (
        <p role="alert">
          Chưa tải được bảng giá. <Link href="/pricing">Thử lại tại trang bảng giá</Link>.
        </p>
      )}
      {plans && plans.length === 0 && <p role="status">Chưa có gói đăng ca khả dụng.</p>}
      {plans && plans.length > 0 && (
        <div className="landing-pricing-grid">
          {plans.slice(0, 3).map((plan) => (
            <article key={plan.id} className={plan.id === featuredId ? 'is-featured' : undefined}>
              {plan.id === featuredId && <em className="landing-plan-badge">Đề xuất</em>}
              <span>{plan.name}</span>
              <h3>{money(plan.price)}</h3>
              <p>
                {plan.post_limit} lượt đăng ca
                {plan.duration_days ? ` / ${plan.duration_days} ngày` : ' tổng cộng'}
              </p>
              <small>{plan.description}</small>
              <Link
                href={plan.code === 'FREE' ? '/register?role=employer' : '/pricing'}
                className={plan.id === featuredId ? 'landing-button landing-button-light' : undefined}
              >
                {plan.code === 'FREE' ? 'Bắt đầu miễn phí' : 'Xem gói'} ↗︎
              </Link>
            </article>
          ))}
        </div>
      )}
      <Link href="/pricing" className="landing-pricing-all">
        Xem toàn bộ bảng giá →
      </Link>
    </section>
  );
}
