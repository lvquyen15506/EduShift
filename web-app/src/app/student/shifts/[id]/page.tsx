'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Button, Card, Empty, Skeleton, Tag, message } from 'antd';
import { ArrowLeftOutlined, CalendarOutlined, DollarOutlined, EnvironmentOutlined } from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import LocationMap from '@/components/LocationMap';
import ApplicationActions from '@/components/student/ApplicationActions';
import { CancellationNote } from '@/components/student/ApplicationCard';
import SimulatedNotice from '@/components/student/SimulatedNotice';
import ShiftConflictAlert, { SHIFT_CONFLICT_ID } from '@/components/student/ShiftConflictAlert';
import { api } from '@/lib/api';
import {
  APPLICATION_STATUS_NOTE,
  applicationApi,
  applicationStatus,
  type ApplicationStatus,
  type ApplicationTarget,
} from '@/lib/applications';
import { formatDateTime, formatLongDate, formatShiftTimes, overnightEnd } from '@/lib/vn-time';

type Shift = {
  id: string;
  employer_id?: string;
  company_name?: string;
  is_simulated?: boolean;
  title: string;
  description?: string;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  start_time: string;
  end_time: string;
  hourly_rate: number;
  required_workers: number;
  required_skills: string[];
  status: string;
  available?: boolean;
  shift_conflict?: boolean;
  application_id?: string | null;
  application_status?: ApplicationStatus | null;
  checked_in_at?: string | null;
  checked_out_at?: string | null;
  completed_at?: string | null;
  reviewed?: boolean;
  cancellation_reason?: string | null;
  cancellation_requested_by?: 'STUDENT' | 'EMPLOYER' | null;
};

function toTarget(shift: Shift): ApplicationTarget | null {
  if (!shift.application_id || !shift.application_status) return null;
  return {
    id: shift.application_id,
    shift_id: shift.id,
    status: shift.application_status,
    start_time: shift.start_time,
    end_time: shift.end_time,
    shift_status: shift.status,
    checked_in_at: shift.checked_in_at ?? null,
    checked_out_at: shift.checked_out_at ?? null,
    reviewed: Boolean(shift.reviewed),
    shift_conflict: Boolean(shift.shift_conflict),
  };
}

export default function ShiftDetail({ params }: { params: Promise<{ id: string }> }) {
  const [id, setId] = useState('');
  const [shift, setShift] = useState<Shift | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  useEffect(() => {
    params.then((value) => setId(value.id)).catch(() => setError('Không thể đọc ca làm'));
  }, [params]);
  const load = useCallback(async () => {
    if (!id) return;
    try {
      setShift(await api<Shift>('/api/shifts/' + encodeURIComponent(id)));
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được chi tiết ca');
    }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);
  const retry = () => {
    setError('');
    void load();
  };
  const apply = async () => {
    if (!shift || busy) return;
    setBusy(true);
    try {
      await applicationApi.apply(shift.id);
      messageApi.success('Đã gửi đơn ứng tuyển');
    } catch (cause) {
      messageApi.error(cause instanceof Error ? cause.message : 'Không thể ứng tuyển');
    }
    await load();
    setBusy(false);
  };
  const target = shift ? toTarget(shift) : null;
  const status = shift?.application_status ?? null;
  const hasOpenApplication = Boolean(status) && status !== 'WITHDRAWN';
  return (
    <AppShell>
      {contextHolder}
      <div className="role-page student-page shift-detail-page">
        <Link href="/student/shifts" className="pricing-back">
          <ArrowLeftOutlined /> Quay lại danh sách ca
        </Link>
        {error && (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              <Button size="small" onClick={retry}>
                Thử lại
              </Button>
            }
          />
        )}
        {!shift && !error ? (
          <Skeleton active />
        ) : error ? null : !shift ? (
          <Empty description="Không tìm thấy ca làm" />
        ) : (
          <>
            <div className="shift-detail-hero">
              <div>
                <span className="eyebrow">CHI TIẾT CA LÀM</span>
                <h1>{shift.title}</h1>
                <p>{shift.company_name || 'Doanh nghiệp EduShift'}</p>
                {shift.employer_id && (
                  <Link
                    className="profile-inline-link"
                    href={'/profiles/employer/' + encodeURIComponent(shift.employer_id)}
                  >
                    Xem hồ sơ doanh nghiệp ↗︎
                  </Link>
                )}
              </div>
              {status && <Tag color={applicationStatus(status).color}>{applicationStatus(status).label}</Tag>}
            </div>
            {shift.is_simulated && <SimulatedNotice />}
            <div className="shift-detail-grid">
              <main>
                <Card className="shift-overview-card">
                  <div className="shift-stat-grid">
                    <div>
                      <CalendarOutlined />
                      <small>Thời gian</small>
                      <b>{formatLongDate(shift.start_time)}</b>
                      <span>{formatShiftTimes(shift.start_time, shift.end_time)} (giờ Việt Nam)</span>
                    </div>
                    <div>
                      <DollarOutlined />
                      <small>Mức lương</small>
                      <b>{Number(shift.hourly_rate || 0).toLocaleString('vi-VN')} ₫</b>
                      <span>mỗi giờ</span>
                    </div>
                    <div>
                      <EnvironmentOutlined />
                      <small>Địa điểm</small>
                      <b>{shift.location.split(',')[0]}</b>
                      <span>
                        {shift.latitude != null ? 'Xem bản đồ bên cạnh' : 'Mở chỉ đường ở bên cạnh'}
                      </span>
                    </div>
                  </div>
                </Card>
                <Card className="shift-description-card">
                  <h2>Mô tả công việc</h2>
                  <p>{shift.description || 'Doanh nghiệp chưa thêm mô tả cho ca này.'}</p>
                  <h3>Yêu cầu kỹ năng</h3>
                  <div className="job-tags">
                    {shift.required_skills.length ? (
                      shift.required_skills.map((skill) => <Tag key={skill}>{skill}</Tag>)
                    ) : (
                      <span className="muted-text">Không yêu cầu kỹ năng cụ thể</span>
                    )}
                  </div>
                </Card>
              </main>
              <aside>
                <Card className="shift-location-card">
                  <h2>Địa điểm làm việc</h2>
                  <LocationMap
                    location={shift.location}
                    latitude={shift.latitude}
                    longitude={shift.longitude}
                  />
                </Card>
                <Card className="shift-action-card">
                  {hasOpenApplication || status === 'WITHDRAWN' ? (
                    <>
                      {status && (
                        <Tag color={applicationStatus(status).color}>{applicationStatus(status).label}</Tag>
                      )}
                      {status === 'INVITED' && (
                        <Alert
                          className="invitation-panel"
                          type="info"
                          showIcon
                          title="Bạn được mời nhận ca này"
                          description={`${shift.company_name || 'Doanh nghiệp'} mời bạn làm ca ${formatDateTime(shift.start_time)}${overnightEnd(shift.start_time, shift.end_time)}. Nhận ca sẽ thêm ca vào lịch của bạn.`}
                        />
                      )}
                      {status && <p>{APPLICATION_STATUS_NOTE[status]}</p>}
                      {shift.completed_at && <p>Hoàn thành lúc {formatDateTime(shift.completed_at)}</p>}
                      {status && (
                        <CancellationNote
                          reason={shift.cancellation_reason ?? null}
                          requestedBy={shift.cancellation_requested_by ?? null}
                          status={status}
                        />
                      )}
                      {target && <ApplicationActions app={target} onChanged={load} messageApi={messageApi} />}
                    </>
                  ) : (
                    <>
                      <p>Kiểm tra kỹ thời gian và địa điểm trước khi ứng tuyển.</p>
                      {shift.shift_conflict ? (
                        <ShiftConflictAlert />
                      ) : shift.available === false ? (
                        <Alert
                          type="warning"
                          showIcon
                          title="Ca này trùng lịch đã khai báo. Bạn vẫn có thể gửi đơn; hãy cân nhắc lịch học, nghỉ ngơi và di chuyển."
                        />
                      ) : null}
                      <Button
                        type="primary"
                        size="large"
                        block
                        loading={busy}
                        disabled={
                          shift.status !== 'OPEN' ||
                          new Date(shift.start_time) <= new Date() ||
                          shift.shift_conflict
                        }
                        aria-describedby={shift.shift_conflict ? SHIFT_CONFLICT_ID : undefined}
                        onClick={() => void apply()}
                      >
                        {shift.status !== 'OPEN' ? 'Ca này chưa thể ứng tuyển' : 'Ứng tuyển ca này'}
                      </Button>
                    </>
                  )}
                </Card>
              </aside>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
