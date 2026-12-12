'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import Funnel from './Funnel';
import WeeklyBars from './WeeklyBars';

type Weekly = {
  weeks: { start: string; seats: number; filled: number }[];
  funnel: { applied: number; accepted: number; completed: number };
};

/** Seats filled week by week and how applications turn into finished shifts, for the signed-in business. */
export default function EmployerCharts() {
  const [data, setData] = useState<Weekly | null>(null);
  useEffect(() => {
    api<Weekly>('/api/employer/stats/weekly')
      .then(setData)
      .catch(() => setData(null));
  }, []);
  if (!data) return null;
  return (
    <section className="chart-grid" aria-label="Biểu đồ tuyển dụng">
      <WeeklyBars
        title="Chỗ cần tuyển và chỗ đã có người, 8 tuần"
        weeks={data.weeks}
        series={[
          { key: 'seats', label: 'Chỗ cần tuyển', color: '#f2b8d2' },
          { key: 'filled', label: 'Đã có người', color: '#b10e6b' },
        ]}
        emptyText="Chưa đủ dữ liệu: biểu đồ hiện khi bạn có ca trong ít nhất 2 tuần."
      />
      <Funnel
        title="Từ đơn đến ca hoàn thành, 8 tuần"
        steps={[
          { label: 'Đơn và lời mời', value: data.funnel.applied },
          { label: 'Được nhận', value: data.funnel.accepted },
          { label: 'Hoàn thành', value: data.funnel.completed },
        ]}
        emptyText="Chưa có đơn ứng tuyển nào trong 8 tuần qua."
      />
    </section>
  );
}
