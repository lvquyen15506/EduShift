'use client';

import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import ShiftForm from '@/components/employer/ShiftForm';
import type { ShiftValues } from '@/components/employer/types';
import { api } from '@/lib/api';

export default function NewShift() {
  const router = useRouter();
  async function create(values: ShiftValues) {
    const shift = await api<{ id: string }>('/api/shifts', {
      method: 'POST',
      body: JSON.stringify(values),
    });
    router.push('/candidates?shift_id=' + encodeURIComponent(shift.id));
  }
  return (
    <AppShell>
      <div className="page-heading">
        <div>
          <span className="eyebrow">QUẢN LÝ CA LÀM VIỆC / CA MỚI</span>
          <h1>Đăng ca làm việc</h1>
          <p>Điền thông tin để tìm đúng người đang rảnh trong ca của bạn.</p>
        </div>
      </div>
      <div className="form-layout">
        <ShiftForm
          submitLabel="Đăng ca & tìm ứng viên"
          savingLabel="Đang đăng ca..."
          onSubmit={create}
          onCancel={() => router.back()}
        />
        <aside className="panel form-aside">
          <span className="aside-icon">✦</span>
          <h2>Matching tự động</h2>
          <p>EduShift lọc ứng viên dựa trên lịch rảnh và kỹ năng phù hợp.</p>
          <div className="aside-item">
            <b>✓</b>
            <span>Không xung đột lịch học</span>
          </div>
          <div className="aside-item">
            <b>✓</b>
            <span>Hiển thị Match Score</span>
          </div>
          <div className="aside-item">
            <b>✓</b>
            <span>Bảo vệ thông tin lịch cá nhân</span>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
