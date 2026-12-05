'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Button, Card, Empty, message, Skeleton, Tag } from 'antd';
import { CalendarOutlined, EnvironmentOutlined, DollarOutlined } from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import { api } from '@/lib/api';
import LocationMap from '@/components/LocationMap';
type Shift = {
  id: string;
  employer_id?: string;
  company_name?: string;
  title: string;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  start_time: string;
  end_time: string;
  hourly_rate: number;
  required_skills: string[];
  applicants: number;
};
export default function StudentShifts() {
  const [rows, setRows] = useState<Shift[] | null>(null);
  const [error, setError] = useState('');
  const [applying, setApplying] = useState<string | null>(null);
  const [messageApi, contextHolder] = message.useMessage();
  const apply = async (id: string) => {
    setApplying(id);
    try {
      await api('/api/applications', { method: 'POST', body: JSON.stringify({ shift_id: id }) });
      messageApi.success('Đã gửi đơn ứng tuyển');
    } catch (e) {
      messageApi.error(e instanceof Error ? e.message : 'Không thể ứng tuyển');
    } finally {
      setApplying(null);
    }
  };
  useEffect(() => {
    api<Shift[]>('/api/shifts')
      .then(setRows)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <AppShell>
      {contextHolder}
      <div className="role-page student-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">SINH VIÊN / TÌM CA LÀM</span>
            <h1>Ca làm phù hợp</h1>
            <p>Các ca đang tuyển được lọc theo trạng thái và lịch của bạn.</p>
          </div>
        </div>
        {error && <Alert type="error" title={error} />}
        {!rows ? (
          error ? null : (
            <Skeleton active />
          )
        ) : rows.length ? (
          <div className="role-cards">
            {rows.map((shift) => (
              <Card key={shift.id} className="job-card">
                <Tag color="green">Đang tuyển</Tag>
                <h3>{shift.title}</h3>
                {shift.employer_id && (
                  <Link
                    className="profile-inline-link"
                    href={'/profiles/employer/' + encodeURIComponent(shift.employer_id)}
                  >
                    Xem hồ sơ doanh nghiệp{shift.company_name ? ' · ' + shift.company_name : ''}
                  </Link>
                )}
                <p>
                  <EnvironmentOutlined /> {shift.location}
                </p>
                <LocationMap
                  location={shift.location}
                  latitude={shift.latitude}
                  longitude={shift.longitude}
                />
                <div className="job-meta">
                  <span>
                    <CalendarOutlined />{' '}
                    {new Date(shift.start_time).toLocaleString('vi-VN', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                  <span>
                    <DollarOutlined /> {Number(shift.hourly_rate || 0).toLocaleString('vi-VN')} ₫/giờ
                  </span>
                </div>
                <div className="job-tags">
                  {shift.required_skills.map((skill) => (
                    <Tag key={skill}>{skill}</Tag>
                  ))}
                </div>
                <div className="job-card-actions">
                  <Link
                    href={'/student/shifts/' + encodeURIComponent(shift.id)}
                    className="action-button secondary block-link"
                  >
                    Xem chi tiết ca
                  </Link>
                  <Button
                    type="primary"
                    block
                    loading={applying === shift.id}
                    onClick={() => apply(shift.id)}
                  >
                    Ứng tuyển ca này
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <Empty description="Chưa có ca đang tuyển" />
        )}
      </div>
    </AppShell>
  );
}
