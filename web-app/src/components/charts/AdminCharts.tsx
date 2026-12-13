'use client';
import { useEffect, useState } from 'react';
import { Switch } from 'antd';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import Funnel from './Funnel';
import WeeklyBars from './WeeklyBars';

type Weekly = {
  weeks: { start: string; students: number; employers: number; shifts: number }[];
  funnel: { applied: number; accepted: number; completed: number };
  simulated_employers: number;
};

/** Growth week by week and the hiring funnel; demo businesses are left out unless the admin asks. */
export default function AdminCharts() {
  const [withDemo, setWithDemo] = useState(false);
  const [data, setData] = useState<Weekly | null>(() =>
    lastAnswer<Weekly>('/api/admin/stats/weekly?include_simulated=false'),
  );
  useEffect(() => {
    api<Weekly>('/api/admin/stats/weekly?include_simulated=' + withDemo)
      .then(setData)
      .catch(() => setData(null));
  }, [withDemo]);
  if (!data) return null;
  return (
    <>
      <div className="chart-toolbar">
        <label>
          <Switch size="small" checked={withDemo} onChange={setWithDemo} /> Tính cả doanh nghiệp mô phỏng
        </label>
        <span>
          {withDemo
            ? 'Đang tính cả ca và doanh nghiệp mô phỏng'
            : data.simulated_employers
              ? `Chỉ số liệu thật (đã loại ${data.simulated_employers} doanh nghiệp mô phỏng)`
              : 'Chưa có doanh nghiệp mô phỏng, mọi số liệu đều là thật'}
        </span>
      </div>
      <section className="chart-grid" aria-label="Biểu đồ nền tảng">
        <WeeklyBars
          title="Tăng trưởng mỗi tuần, 8 tuần"
          weeks={data.weeks}
          series={[
            { key: 'students', label: 'Sinh viên mới', color: '#1f9d63' },
            { key: 'employers', label: 'Doanh nghiệp mới', color: '#c98a00' },
            { key: 'shifts', label: 'Ca được đăng', color: '#b10e6b' },
          ]}
          emptyText="Chưa đủ dữ liệu: biểu đồ hiện khi có hoạt động trong ít nhất 2 tuần."
        />
        <Funnel
          title="Hiệu quả ghép ca, 8 tuần"
          steps={[
            { label: 'Đơn và lời mời', value: data.funnel.applied },
            { label: 'Được nhận', value: data.funnel.accepted },
            { label: 'Hoàn thành', value: data.funnel.completed },
          ]}
          emptyText="Chưa có đơn ứng tuyển nào trong 8 tuần qua."
        />
      </section>
    </>
  );
}
