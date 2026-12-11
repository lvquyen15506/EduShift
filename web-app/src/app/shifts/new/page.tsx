'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import PostedShiftsPanel from '@/components/employer/PostedShiftsPanel';
import ShiftForm from '@/components/employer/ShiftForm';
import type { ShiftDetails, ShiftSlot } from '@/components/employer/types';
import { api } from '@/lib/api';

type BulkResult = { shifts: { id: string }[]; matched_students: number };

function post<T>(path: string, body: object): Promise<T> {
  return api<T>(path, { method: 'POST', body: JSON.stringify(body) });
}

export default function NewShift() {
  const router = useRouter();
  const [posted, setPosted] = useState<BulkResult | null>(null);

  async function create(details: ShiftDetails, slots: ShiftSlot[]) {
    if (slots.length > 1) {
      setPosted(await post<BulkResult>('/api/shifts/bulk', { ...details, slots }));
      return;
    }
    const shift = await post<{ id: string }>('/api/shifts', { ...details, ...slots[0] });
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
        {posted ? (
          <PostedShiftsPanel
            count={posted.shifts.length}
            matchedStudents={posted.matched_students}
            onPostAnother={() => setPosted(null)}
          />
        ) : (
          <ShiftForm
            submitLabel="Đăng ca & tìm ứng viên"
            savingLabel="Đang đăng ca..."
            onSubmit={create}
            onCancel={() => router.back()}
          />
        )}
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
