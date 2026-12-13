'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Card, Empty, Skeleton, Tag } from 'antd';
import {
  ArrowRightOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import FitBadge from '@/components/student/FitBadge';
import type { ShiftFit } from '@/lib/shift-fit';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import { formatDateTime, overnightEnd } from '@/lib/vn-time';
type Shift = ShiftFit & {
  id: string;
  title: string;
  location: string;
  start_time: string;
  end_time: string;
  hourly_rate: number;
  required_skills: string[];
};
type Data = {
  stats: {
    available_shifts: number;
    pending_applications: number;
    accepted_applications: number;
    schedule_declared?: boolean;
    week?: { study: number; busy: number; free: number };
  };
  recommended_shifts: Shift[];
};
/** This week at a glance, or a nudge to declare a timetable so suggestions can be trusted. */
function WeekSummary({ stats }: { stats: Data['stats'] }) {
  if (!stats.week) return null;
  if (!stats.schedule_declared)
    return (
      <div className="week-summary week-empty">
        <b>Bạn chưa khai báo lịch học</b>
        <span>Thêm lịch để EduShift loại các ca trùng giờ học.</span>
        <Link href="/student/schedule" className="action-button primary">
          Khai báo lịch
        </Link>
      </div>
    );
  const { study, busy, free } = stats.week;
  return (
    <div className="week-summary">
      <b>Tuần này của bạn</b>
      <ul>
        <li>
          <i className="dot study" /> {study} buổi học
        </li>
        <li>
          <i className="dot busy" /> {busy} lúc bận
        </li>
        <li>
          <i className="dot free" /> {free} lúc rảnh
        </li>
      </ul>
      <Link href="/student/schedule">Cập nhật lịch →</Link>
    </div>
  );
}

export default function StudentHome() {
  const [data, setData] = useState<Data | null>(() => lastAnswer<Data>('/api/student/dashboard'));
  const [error, setError] = useState('');
  useEffect(() => {
    api<Data>('/api/student/dashboard')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <AppShell>
      <div className="role-page student-page">
        <div className="role-hero">
          <div>
            <span className="eyebrow">BẢNG ĐIỀU KHIỂN SINH VIÊN</span>
            <h1>Chọn ca vừa lịch học của bạn</h1>
            <p>EduShift chỉ gợi ý ca không trùng giờ học và giờ bận bạn đã khai báo.</p>
            <div className="student-hero-actions">
              <Link href="/student/shifts" className="action-button primary">
                <SearchOutlined /> Khám phá ca làm
              </Link>
              <Link href="/student/schedule" className="action-button secondary">
                <CalendarOutlined /> Xem lịch học
              </Link>
            </div>
          </div>
          {data && <WeekSummary stats={data.stats} />}
        </div>
        {error && <Alert type="error" title={error} />}
        {!data ? (
          error ? null : (
            <Skeleton active />
          )
        ) : (
          <>
            <div className="role-metrics">
              <Card>
                <div className="metric-icon pink">
                  <SearchOutlined />
                </div>
                <small>Ca hợp lịch của bạn</small>
                <strong>{data.stats.available_shifts}</strong>
                <span>Không trùng giờ học, giờ bận</span>
              </Card>
              <Card>
                <div className="metric-icon yellow">
                  <ClockCircleOutlined />
                </div>
                <small>Đơn đang chờ</small>
                <strong>{data.stats.pending_applications}</strong>
                <span>Đang được doanh nghiệp xem xét</span>
              </Card>
              <Card>
                <div className="metric-icon green">
                  <CheckCircleOutlined />
                </div>
                <small>Đã được nhận</small>
                <strong>{data.stats.accepted_applications}</strong>
                <span>Ca làm đã xác nhận</span>
              </Card>
            </div>
            <div className="role-section-head">
              <div>
                <span className="eyebrow">DÀNH CHO BẠN</span>
                <h2>Ca hợp với bạn nhất</h2>
                <p>Xếp theo mức phù hợp với lịch, kỹ năng và khoảng cách.</p>
              </div>
              <Link href="/student/shifts">
                Xem tất cả <ArrowRightOutlined />
              </Link>
            </div>
            <div className="role-cards">
              {data.recommended_shifts.length ? (
                data.recommended_shifts.map((shift) => (
                  <Card key={shift.id} className="job-card">
                    <h3>{shift.title}</h3>
                    <p>{shift.location}</p>
                    <div className="job-meta">
                      <span>
                        <CalendarOutlined /> {formatDateTime(shift.start_time)}
                        {overnightEnd(shift.start_time, shift.end_time)}
                      </span>
                      <span>{Number(shift.hourly_rate || 0).toLocaleString('vi-VN')} ₫/giờ</span>
                    </div>
                    <div className="job-tags">
                      {shift.required_skills.map((skill) => (
                        <Tag key={skill}>{skill}</Tag>
                      ))}
                    </div>
                    <FitBadge fit={shift} />
                    <Link
                      href={'/student/shifts/' + encodeURIComponent(shift.id)}
                      className="action-button secondary block-link"
                    >
                      Xem ca làm <ArrowRightOutlined />
                    </Link>
                  </Card>
                ))
              ) : (
                <Empty description="Chưa có ca nào hợp lịch của bạn">
                  <Link href="/student/shifts" className="action-button secondary">
                    Xem tất cả ca
                  </Link>
                </Empty>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
