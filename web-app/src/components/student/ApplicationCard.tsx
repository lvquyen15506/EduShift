'use client';
import Link from 'next/link';
import { Alert, Card, Tag } from 'antd';
import type { MessageInstance } from 'antd/es/message/interface';
import { CalendarOutlined, DollarOutlined, EnvironmentOutlined } from '@ant-design/icons';
import ApplicationActions from '@/components/student/ApplicationActions';
import { applicationStatus, type StudentApplication } from '@/lib/applications';
import { formatShiftRange } from '@/lib/vn-time';

type Requester = 'STUDENT' | 'EMPLOYER' | null;

/** Shows why an application was cancelled or why leave was requested. */
export function CancellationNote({
  reason,
  requestedBy,
  status,
}: {
  reason: string | null;
  requestedBy: Requester;
  status: string;
}) {
  if (!reason) return null;
  const title =
    requestedBy === 'STUDENT'
      ? 'Lý do xin nghỉ của bạn'
      : status === 'CANCELLED'
        ? 'Lý do doanh nghiệp huỷ ca'
        : 'Lý do';
  return <Alert className="cancellation-note" type="warning" showIcon title={title} description={reason} />;
}

export default function ApplicationCard({
  application,
  onChanged,
  messageApi,
}: {
  application: StudentApplication;
  onChanged: () => void | Promise<void>;
  messageApi: MessageInstance;
}) {
  const status = applicationStatus(application.status);
  return (
    <Card className="job-card application-card">
      <div className="application-card-head">
        <Tag color={status.color}>{status.label}</Tag>
        {application.match_score > 0 && <small>Phù hợp {Math.round(application.match_score)}%</small>}
      </div>
      <h3>
        <Link href={'/student/shifts/' + encodeURIComponent(application.shift_id)}>{application.title}</Link>
      </h3>
      <p className="application-company">{application.company_name}</p>
      <p>
        <EnvironmentOutlined /> {application.location}
      </p>
      <div className="job-meta">
        <span>
          <CalendarOutlined /> {formatShiftRange(application.start_time, application.end_time)}
        </span>
        <span>
          <DollarOutlined /> {Number(application.hourly_rate || 0).toLocaleString('vi-VN')} ₫/giờ
        </span>
      </div>
      <CancellationNote
        reason={application.cancellation_reason}
        requestedBy={application.cancellation_requested_by}
        status={application.status}
      />
      <ApplicationActions
        app={{
          id: application.id,
          shift_id: application.shift_id,
          status: application.status,
          start_time: application.start_time,
          end_time: application.end_time,
          shift_status: application.shift_status,
          checked_in_at: application.checked_in_at,
          checked_out_at: application.checked_out_at,
          reviewed: application.reviewed,
        }}
        onChanged={onChanged}
        messageApi={messageApi}
      />
      <Link
        href={'/student/shifts/' + encodeURIComponent(application.shift_id)}
        className="action-button secondary block-link"
      >
        Xem chi tiết ca
      </Link>
    </Card>
  );
}
