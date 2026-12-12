'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Card, Empty, Skeleton, Tag } from 'antd';
import {
  ArrowRightOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import VerificationNotice, { useAwaitingVerification } from '@/components/employer/VerificationNotice';
import EmployerPlan from '../employer-plan';
import PostShiftButton from '@/components/employer/PostShiftButton';
import EmployerCharts from '@/components/charts/EmployerCharts';
import { api } from '@/lib/api';
import { formatVnDateTime } from '@/components/employer/vnTime';
import { overnightEnd } from '@/lib/vn-time';
type Shift = {
  id: string;
  title: string;
  location: string;
  start_time: string;
  end_time: string;
  status: string;
  applicants: number;
  required_workers: number;
};
type Candidate = { id: string; name: string; university?: string; score: number; shift_id: string };
type Data = {
  stats: { open_shifts: number; new_applications: number; upcoming_shifts: number; fill_rate: number };
  recent_shifts: Shift[];
  top_candidates: Candidate[];
  activity_7_days: { date: string; applications: number }[];
  upcoming_schedule: Shift[];
};
const statusLabel: Record<string, string> = {
  OPEN: 'Đang tuyển',
  FULL: 'Đã đủ người',
  CLOSED: 'Đã đóng tuyển',
  DRAFT: 'Bản nháp',
};
export default function Dashboard() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [companyName, setCompanyName] = useState('');
  const awaitingVerification = useAwaitingVerification();
  useEffect(() => {
    api<Data>('/api/dashboard')
      .then(setData)
      .catch((e) => setError(e.message));
    api<{ profile?: { company_name?: string } }>('/api/auth/me')
      .then((me) => setCompanyName(me.profile?.company_name || ''))
      .catch(() => {});
  }, []);
  return (
    <AppShell>
      <div className="role-page employer-page">
        <div className="role-hero">
          <div>
            <span className="eyebrow">BẢNG ĐIỀU KHIỂN DOANH NGHIỆP</span>
            <h1>Xin chào{companyName ? ', ' + companyName : ''}</h1>
            <p>Quản lý ca làm và tìm đúng ứng viên phù hợp với nhu cầu của bạn.</p>
          </div>
          <PostShiftButton />
        </div>
        {awaitingVerification && <VerificationNotice />}
        <EmployerPlan />
        {error && <Alert type="error" title={error} />}
        {!data ? (
          error ? null : (
            <Skeleton active />
          )
        ) : (
          <>
            <div className="role-metrics employer-metrics">
              <Card>
                <div className="metric-icon pink">
                  <CalendarOutlined />
                </div>
                <small>Ca đang tuyển</small>
                <strong>{data.stats.open_shifts}</strong>
                <span>Đang mở trên hệ thống</span>
              </Card>
              <Card>
                <div className="metric-icon green">
                  <TeamOutlined />
                </div>
                <small>Ứng viên mới</small>
                <strong>{data.stats.new_applications}</strong>
                <span>Đơn đang chờ bạn duyệt</span>
              </Card>
              <Card>
                <div className="metric-icon yellow">
                  <ClockCircleOutlined />
                </div>
                <small>Ca sắp diễn ra</small>
                <strong>{data.stats.upcoming_shifts}</strong>
                <span>Trong thời gian tới</span>
              </Card>
              <Card>
                <div className="metric-icon purple">
                  <CheckCircleOutlined />
                </div>
                <small>Chỗ đã có người</small>
                <strong>{data.stats.fill_rate}%</strong>
                <span>Trên tổng số chỗ cần tuyển</span>
              </Card>
            </div>
            <EmployerCharts />
            <div className="role-section-head">
              <div>
                <span className="eyebrow">VẬN HÀNH HÔM NAY</span>
                <h2>Ca làm gần đây</h2>
                <p>Theo dõi tiến độ tuyển người theo từng ca.</p>
              </div>
              <Link href="/shifts">
                Xem tất cả <ArrowRightOutlined />
              </Link>
            </div>
            <div className="content-grid">
              <Card className="dashboard-panel">
                <div className="dashboard-panel-list">
                  {data.recent_shifts.length ? (
                    data.recent_shifts.map((shift) => (
                      <Link
                        href={'/candidates?shift_id=' + shift.id}
                        className="dashboard-row"
                        key={shift.id}
                      >
                        <div className="row-icon">
                          <CalendarOutlined />
                        </div>
                        <div className="row-copy">
                          <b>{shift.title}</b>
                          <small>{shift.location}</small>
                          <small>
                            {formatVnDateTime(shift.start_time)}
                            {overnightEnd(shift.start_time, shift.end_time)}
                          </small>
                        </div>
                        <Tag color={shift.status === 'OPEN' ? 'green' : 'default'}>
                          {statusLabel[shift.status] || shift.status}
                        </Tag>
                        <span className="row-count">
                          {shift.applicants} đơn / {shift.required_workers} vị trí
                        </span>
                      </Link>
                    ))
                  ) : (
                    <Empty description="Chưa có ca làm" />
                  )}
                </div>
              </Card>
              <Card className="dashboard-panel">
                <div className="panel-heading compact">
                  <div>
                    <h2>Ứng viên phù hợp</h2>
                    <p>Xếp theo mức phù hợp với ca đang tuyển</p>
                  </div>
                  <Link
                    href={
                      data.top_candidates[0]
                        ? '/candidates?shift_id=' + data.top_candidates[0].shift_id
                        : '/candidates'
                    }
                  >
                    Xem tất cả
                  </Link>
                </div>
                <div className="dashboard-panel-list">
                  {data.top_candidates.length ? (
                    data.top_candidates.slice(0, 4).map((candidate) => (
                      <Link
                        href={'/candidates?shift_id=' + candidate.shift_id}
                        className="dashboard-row"
                        key={candidate.id}
                      >
                        <div className="candidate-avatar">
                          {candidate.name
                            .split(' ')
                            .map((x) => x[0])
                            .slice(-2)
                            .join('')}
                        </div>
                        <div className="row-copy">
                          <b>{candidate.name}</b>
                          <small>{candidate.university || 'Ứng viên EduShift'}</small>
                        </div>
                        <strong className="match-score">
                          {candidate.score}%<small>phù hợp</small>
                        </strong>
                      </Link>
                    ))
                  ) : (
                    <Empty description="Chưa có ứng viên" />
                  )}
                </div>
              </Card>
            </div>
            <div className="dashboard-extras">
              <Card className="dashboard-panel">
                <div className="panel-heading compact">
                  <div>
                    <h2>Đơn ứng tuyển 7 ngày</h2>
                    <p>Số đơn gửi đến các ca của bạn theo ngày UTC</p>
                  </div>
                </div>
                <div className="activity-bars">
                  {data.activity_7_days.map((day) => (
                    <div className="activity-day" key={day.date}>
                      <strong>{day.applications}</strong>
                      <div className="activity-track">
                        <span
                          style={{
                            height:
                              Math.max(
                                6,
                                (day.applications /
                                  Math.max(1, ...data.activity_7_days.map((item) => item.applications))) *
                                  100,
                              ) + '%',
                          }}
                        />
                      </div>
                      <small>
                        {new Date(day.date + 'T00:00:00').toLocaleDateString('vi-VN', { weekday: 'short' })}
                      </small>
                    </div>
                  ))}
                </div>
              </Card>
              <Card className="dashboard-panel">
                <div className="panel-heading compact">
                  <div>
                    <h2>Lịch ca sắp tới</h2>
                    <p>5 ca gần nhất theo giờ bắt đầu</p>
                  </div>
                  <Link href="/shifts">Xem tất cả</Link>
                </div>
                <div className="dashboard-panel-list">
                  {data.upcoming_schedule.length ? (
                    data.upcoming_schedule.map((shift) => (
                      <Link
                        href={'/candidates?shift_id=' + shift.id}
                        className="dashboard-row"
                        key={shift.id}
                      >
                        <div className="row-icon">
                          <CalendarOutlined />
                        </div>
                        <div className="row-copy">
                          <b>{shift.title}</b>
                          <small>
                            {formatVnDateTime(shift.start_time)}
                            {overnightEnd(shift.start_time, shift.end_time)}
                          </small>
                          <small>
                            {shift.applicants} đơn / {shift.required_workers} vị trí
                          </small>
                        </div>
                      </Link>
                    ))
                  ) : (
                    <Empty description="Chưa có ca sắp tới" />
                  )}
                </div>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
