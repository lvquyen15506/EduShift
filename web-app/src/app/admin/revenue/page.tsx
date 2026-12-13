'use client';
import { useEffect, useState } from 'react';
import { Alert, Segmented, Skeleton, Switch } from 'antd';
import AppShell from '@/components/AppShell';
import FinanceTabs from '@/components/admin/FinanceTabs';
import {
  AreaTrend,
  Donut,
  MonthColumns,
  MonthLines,
  OTHER,
  RankBars,
  SERIES,
  Spark,
} from '@/components/charts/RevenueCharts';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import { formatVnd } from '@/lib/money';

type Revenue = {
  summary: {
    cash_total: number;
    cash_this_month: number;
    cash_last_month: number;
    change_percent: number | null;
    topup_total: number;
    plan_direct_total: number;
    balance_spent_total: number;
    outstanding_balance: number;
    admin_credit_total: number;
    admin_debit_total: number;
    paid_orders: number;
    average_order: number;
    paying_employers: number;
    pending_orders: number;
  };
  months: {
    month: string;
    topup: number;
    plan: number;
    balance_spent: number;
    orders: number;
    payers: number;
  }[];
  days: { day: string; amount: number }[];
  methods: { method: string; count: number; amount: number }[];
  plans: { name: string; count: number; amount: number; via_balance: number }[];
  top_employers: { employer_id: string; name: string; amount: number }[];
  simulated_employers: number;
  all_mock: boolean;
};

// Fixed identity per meaning, so the same thing has the same color in every chart.
const C = { topup: SERIES[0], plan: SERIES[1], spent: SERIES[2], count: SERIES[3] };
const METHOD: Record<string, { label: string; color: string }> = {
  QR: { label: 'Mã QR', color: SERIES[0] },
  CARD: { label: 'Thẻ', color: SERIES[1] },
  WALLET: { label: 'Ví điện tử', color: SERIES[3] },
  BALANCE: { label: 'Số dư EduShift', color: SERIES[2] },
};

function Change({ value }: { value: number | null }) {
  if (value === null) return <>chưa có tháng trước để so sánh</>;
  return (
    <>
      <b className={value >= 0 ? 'is-up' : 'is-down'}>
        {value >= 0 ? '▲' : '▼'} {Math.abs(value).toLocaleString('vi-VN')}%
      </b>{' '}
      so với tháng trước
    </>
  );
}

export default function AdminRevenue() {
  const [data, setData] = useState<Revenue | null>(() =>
    lastAnswer<Revenue>('/api/admin/stats/revenue?months=6&include_simulated=false'),
  );
  const [error, setError] = useState('');
  const [months, setMonths] = useState(6);
  const [withDemo, setWithDemo] = useState(false);
  useEffect(() => {
    api<Revenue>(`/api/admin/stats/revenue?months=${months}&include_simulated=${withDemo}`)
      .then((value) => {
        setData(value);
        setError('');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Không tải được doanh thu'));
  }, [months, withDemo]);
  const s = data?.summary;
  const cashByMonth = data?.months.map((m) => m.topup + m.plan) ?? [];
  const topPlans = data?.plans.slice(0, 3) ?? [];
  const otherPlans = data?.plans.slice(3).reduce((sum, row) => sum + row.amount, 0) ?? 0;
  return (
    <AppShell>
      <div className="role-page admin-page revenue-page">
        <FinanceTabs />
        <div className="role-heading">
          <div>
            <span className="eyebrow">QUẢN TRỊ / DOANH THU</span>
            <h1>Doanh thu</h1>
            <p>Tiền doanh nghiệp đã trả, số dư đã dùng và số dư còn giữ hộ.</p>
          </div>
        </div>
        <div className="chart-toolbar">
          <label>
            <Switch size="small" checked={withDemo} onChange={setWithDemo} /> Tính cả doanh nghiệp mô phỏng
          </label>
          <Segmented
            aria-label="Khoảng thời gian"
            value={months}
            onChange={(value) => setMonths(Number(value))}
            options={[
              { label: '6 tháng', value: 6 },
              { label: '12 tháng', value: 12 },
            ]}
          />
        </div>
        {data?.all_mock && (
          <Alert
            type="info"
            showIcon
            title="Toàn bộ là thanh toán thử nghiệm"
            description="Cổng thanh toán đang ở chế độ mô phỏng nên các con số dưới đây chưa phải tiền thật."
            style={{ marginBottom: 20 }}
          />
        )}
        {error && <Alert type="error" title={error} style={{ marginBottom: 20 }} />}
        {!data && !error && <Skeleton active />}
        {data && s && (
          <>
            <section className="revenue-kpis" aria-label="Chỉ số doanh thu">
              <div className="revenue-kpi is-main">
                <small>Doanh thu tháng này</small>
                <strong data-testid="revenue-this-month">{formatVnd(s.cash_this_month)}</strong>
                <span>
                  <Change value={s.change_percent} />
                </span>
                <Spark values={cashByMonth} />
              </div>
              <div className="revenue-kpi">
                <small>Tổng tiền đã thu</small>
                <strong>{formatVnd(s.cash_total)}</strong>
                <span>
                  {s.paid_orders} đơn · TB {formatVnd(s.average_order)}/đơn
                </span>
                <Spark values={data.months.map((m) => m.orders)} color={C.count} />
              </div>
              <div className="revenue-kpi">
                <small>Số dư đã dùng mua gói</small>
                <strong>{formatVnd(s.balance_spent_total)}</strong>
                <span>Không tính thêm vào doanh thu</span>
                <Spark values={data.months.map((m) => m.balance_spent)} color={C.spent} />
              </div>
              <div className="revenue-kpi">
                <small>Số dư đang giữ hộ</small>
                <strong data-testid="revenue-outstanding">{formatVnd(s.outstanding_balance)}</strong>
                <span>{s.paying_employers} doanh nghiệp đã trả tiền</span>
              </div>
            </section>
            <ul className="revenue-chips" aria-label="Chỉ số phụ">
              <li>
                EduShift cộng tặng <b>{formatVnd(s.admin_credit_total)}</b>
              </li>
              <li>
                EduShift trừ lại <b>{formatVnd(s.admin_debit_total)}</b>
              </li>
              <li>
                Đơn đang chờ thanh toán <b>{s.pending_orders}</b>
              </li>
            </ul>

            <div className="rv-grid">
              <MonthColumns
                title={`Doanh thu theo tháng, ${months} tháng`}
                months={data.months}
                stacked
                series={[
                  { key: 'topup', label: 'Nạp số dư', color: C.topup },
                  { key: 'plan', label: 'Mua gói trực tiếp', color: C.plan },
                ]}
                emptyText="Chưa có khoản thu nào trong khoảng này."
              />
              <Donut
                title="Cơ cấu doanh thu"
                centerLabel="Tổng đã thu"
                slices={[
                  { label: 'Nạp số dư', value: s.topup_total, color: C.topup },
                  { label: 'Mua gói trực tiếp', value: s.plan_direct_total, color: C.plan },
                ]}
                emptyText="Chưa có khoản thu nào."
              />
              <AreaTrend
                title="Tiền thu mỗi ngày, 30 ngày gần nhất"
                points={data.days}
                emptyText="30 ngày qua chưa có khoản thu nào."
              />
              <Donut
                title="Phương thức thanh toán"
                centerLabel="Giá trị đơn"
                slices={data.methods.map((row) => ({
                  label: METHOD[row.method]?.label ?? 'Khác',
                  value: row.amount,
                  color: METHOD[row.method]?.color ?? OTHER,
                  note: `${row.count} đơn`,
                }))}
                emptyText="Chưa có đơn thành công."
              />
              <MonthColumns
                title="Số dư: tiền nạp vào và đã dùng mua gói"
                months={data.months}
                series={[
                  { key: 'topup', label: 'Nạp vào', color: C.topup },
                  { key: 'balance_spent', label: 'Dùng mua gói', color: C.spent },
                ]}
                emptyText="Chưa có biến động số dư trong khoảng này."
              />
              <MonthLines
                title="Số đơn và doanh nghiệp trả tiền mỗi tháng"
                months={data.months}
                series={[
                  { key: 'orders', label: 'Đơn đã thu', color: C.topup },
                  { key: 'payers', label: 'DN trả tiền', color: C.count },
                ]}
                emptyText="Chưa có đơn nào trong khoảng này."
              />
              <Donut
                title="Gói bán chạy"
                centerLabel="Giá trị gói"
                slices={[
                  ...topPlans.map((row, index) => ({
                    label: row.name,
                    value: row.amount,
                    color: SERIES[index],
                    note: `${row.count} lượt · ${row.via_balance} trả bằng số dư`,
                  })),
                  ...(otherPlans ? [{ label: 'Gói khác', value: otherPlans, color: OTHER }] : []),
                ]}
                emptyText="Chưa bán được gói nào."
              />
              <RankBars
                title="Doanh nghiệp trả nhiều nhất"
                rows={data.top_employers.map((row) => ({ label: row.name, value: row.amount }))}
                emptyText="Chưa có doanh nghiệp trả tiền."
              />
            </div>
            <p className="revenue-note">
              Doanh thu chỉ gồm tiền trả qua cổng thanh toán. Gói mua bằng số dư và tiền EduShift cộng tặng
              không được tính lại.
            </p>
          </>
        )}
      </div>
    </AppShell>
  );
}
