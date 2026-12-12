'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Alert, Button, Skeleton } from 'antd';
import AppShell from '@/components/AppShell';
import ShiftDraftPreview, { EMPTY_DRAFT, type ShiftDraft } from '@/components/employer/ShiftDraftPreview';
import ShiftForm from '@/components/employer/ShiftForm';
import type {
  EmployerApplication,
  EmployerShift,
  ShiftDetails,
  ShiftSlot,
  ShiftValues,
} from '@/components/employer/types';
import { parseApiDate } from '@/components/employer/vnTime';
import { api } from '@/lib/api';

type Loaded = { shift: EmployerShift; locked: boolean };

/** Only the fields whose value differs from the stored shift. */
function changedFields(shift: EmployerShift, values: ShiftValues): Partial<ShiftValues> {
  const changes: Partial<ShiftValues> = {};
  const sameTime = (a: string, b: string) => parseApiDate(a).getTime() === parseApiDate(b).getTime();
  if (values.title !== shift.title) changes.title = values.title;
  if (values.description !== (shift.description ?? '')) changes.description = values.description;
  if (values.location !== shift.location) changes.location = values.location;
  if (values.latitude !== shift.latitude) changes.latitude = values.latitude;
  if (values.longitude !== shift.longitude) changes.longitude = values.longitude;
  if (!sameTime(values.start_time, shift.start_time)) changes.start_time = values.start_time;
  if (!sameTime(values.end_time, shift.end_time)) changes.end_time = values.end_time;
  if (values.hourly_rate !== shift.hourly_rate) changes.hourly_rate = values.hourly_rate;
  if (values.required_workers !== shift.required_workers) changes.required_workers = values.required_workers;
  if (values.required_skills.join(',') !== shift.required_skills.join(','))
    changes.required_skills = values.required_skills;
  return changes;
}

export default function EditShift() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [draft, setDraft] = useState<ShiftDraft>(EMPTY_DRAFT);
  const id = encodeURIComponent(params.id);

  const load = useCallback(async () => {
    setError('');
    setLoaded(null);
    try {
      const [shift, applications] = await Promise.all([
        api<EmployerShift>('/api/shifts/' + id),
        api<EmployerApplication[]>('/api/shifts/' + id + '/applications'),
      ]);
      const locked = applications.some(
        (item) => item.status === 'ACCEPTED' || item.status === 'LEAVE_REQUESTED',
      );
      setLoaded({ shift, locked });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được ca làm việc.');
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and on retry
    void load();
  }, [load, reloadKey]);

  async function save(details: ShiftDetails, [slot]: ShiftSlot[]) {
    if (!loaded) return;
    const changes = changedFields(loaded.shift, { ...details, ...slot });
    if (!Object.keys(changes).length) throw new Error('Bạn chưa thay đổi thông tin nào.');
    await api('/api/shifts/' + id, { method: 'PATCH', body: JSON.stringify(changes) });
    router.push('/shifts');
  }

  const started = loaded ? parseApiDate(loaded.shift.start_time) <= new Date() : false;
  return (
    <AppShell>
      <div className="page-heading">
        <div>
          <span className="eyebrow">QUẢN LÝ CA LÀM VIỆC / CHỈNH SỬA</span>
          <h1>Chỉnh sửa ca làm việc</h1>
          <p>Cập nhật thông tin ca. Sinh viên liên quan sẽ được báo khi giờ, địa điểm hoặc lương đổi.</p>
        </div>
      </div>
      {error && (
        <Alert
          type="error"
          title={error}
          action={
            <Button size="small" onClick={() => setReloadKey((key) => key + 1)}>
              Thử lại
            </Button>
          }
          style={{ marginBottom: 20 }}
        />
      )}
      {!loaded && !error && <Skeleton active />}
      {loaded && started && (
        <Alert
          type="warning"
          showIcon
          title="Ca này đã bắt đầu nên không thể chỉnh sửa."
          action={<Link href="/shifts">Quay lại danh sách</Link>}
        />
      )}
      {loaded && !started && (
        <div className="form-layout">
          <ShiftForm
            key={reloadKey}
            initial={loaded.shift}
            locked={loaded.locked}
            submitLabel="Lưu thay đổi"
            savingLabel="Đang lưu..."
            onSubmit={save}
            onCancel={() => router.push('/shifts')}
            onDraftChange={setDraft}
          />
          <ShiftDraftPreview draft={draft} />
        </div>
      )}
    </AppShell>
  );
}
