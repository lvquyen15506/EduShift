'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Card, Empty, Skeleton, Table, Tag } from 'antd';
import { labelledColumns } from '@/lib/table-cards';
import {
  AuditOutlined,
  CalendarOutlined,
  FileDoneOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import AdminCharts from '@/components/charts/AdminCharts';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
type User = { id: string; name: string; email: string | null; role: string; created_at: string };
type Data = {
  stats: {
    users: number;
    students: number;
    employers: number;
    shifts: number;
    applications: number;
    unverified_employers: number;
    simulated_employers?: number;
    leave_requests?: number;
  };
  recent_users: User[];
};
const PENDING_LINK = '/admin/users?role=EMPLOYER&approval=pending';

export default function AdminDashboard() {
  const [data, setData] = useState<Data | null>(() => lastAnswer<Data>('/api/admin/dashboard'));
  const [error, setError] = useState('');
  useEffect(() => {
    api<Data>('/api/admin/dashboard')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  const stats = data
    ? [
        { label: 'Tổng tài khoản', value: data.stats.users, icon: <TeamOutlined />, tone: 'pink' },
        { label: 'Sinh viên', value: data.stats.students, icon: <UserOutlined />, tone: 'green' },
        {
          label: 'Doanh nghiệp',
          value: data.stats.employers,
          icon: <AuditOutlined />,
          tone: 'yellow',
          note: data.stats.simulated_employers
            ? `Trong đó ${data.stats.simulated_employers} doanh nghiệp mô phỏng`
            : undefined,
        },
        { label: 'Ca làm việc', value: data.stats.shifts, icon: <CalendarOutlined />, tone: 'purple' },
        { label: 'Đơn ứng tuyển', value: data.stats.applications, icon: <FileDoneOutlined />, tone: 'pink' },
        {
          label: 'Chờ duyệt',
          value: data.stats.unverified_employers,
          icon: <AuditOutlined />,
          tone: 'yellow',
          href: PENDING_LINK,
          note: 'Bấm để xem danh sách',
        },
      ]
    : [];
  const todo = data
    ? [
        data.stats.unverified_employers > 0 && {
          key: 'verify',
          text: `${data.stats.unverified_employers} doanh nghiệp đang chờ duyệt`,
          href: PENDING_LINK,
          action: 'Duyệt ngay',
        },
        (data.stats.leave_requests ?? 0) > 0 && {
          key: 'leave',
          text: `${data.stats.leave_requests} đơn xin nghỉ đang chờ doanh nghiệp duyệt (doanh nghiệp tự xử lý)`,
          href: '',
          action: '',
        },
      ].filter((item): item is { key: string; text: string; href: string; action: string } => Boolean(item))
    : [];
  return (
    <AppShell>
      <div className="role-page admin-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">QUẢN TRỊ HỆ THỐNG</span>
            <h1>Tổng quan nền tảng</h1>
            <p>Theo dõi tài khoản, doanh nghiệp và hoạt động tuyển dụng trên EduShift.</p>
          </div>
          <Tag color="green">Hệ thống đang hoạt động</Tag>
        </div>
        {error && <Alert type="error" title={error} />}
        {!data ? (
          error ? null : (
            <Skeleton active />
          )
        ) : (
          <>
            <Card className={'admin-todo' + (todo.length ? '' : ' is-clear')}>
              <b>Việc cần làm</b>
              {todo.length ? (
                <ul>
                  {todo.map((item) => (
                    <li key={item.key}>
                      <span>{item.text}</span>
                      {item.href && <Link href={item.href}>{item.action} →</Link>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>✓ Không có việc nào đang chờ.</p>
              )}
            </Card>
            <div className="role-metrics admin-metrics">
              {stats.map((item) => {
                const body = (
                  <>
                    <div className={'metric-icon ' + item.tone}>{item.icon}</div>
                    <small>{item.label}</small>
                    <strong>{item.value}</strong>
                    {item.note && <span>{item.note}</span>}
                  </>
                );
                return item.href ? (
                  <Link key={item.label} href={item.href} className="metric-link">
                    <Card hoverable>{body}</Card>
                  </Link>
                ) : (
                  <Card key={item.label}>{body}</Card>
                );
              })}
            </div>
            <AdminCharts />
            <div className="role-section-head">
              <div>
                <span className="eyebrow">HOẠT ĐỘNG GẦN ĐÂY</span>
                <h2>Tài khoản mới</h2>
              </div>
              <Link href="/admin/users">Xem tài khoản →</Link>
            </div>
            <Card className="admin-table-card">
              <Table
                className="table-cards"
                rowKey="id"
                dataSource={data.recent_users}
                scroll={{ x: 640 }}
                locale={{ emptyText: <Empty description="Chưa có tài khoản" /> }}
                pagination={false}
                columns={labelledColumns([
                  { title: 'Tài khoản', dataIndex: 'name' },
                  { title: 'Email', dataIndex: 'email' },
                  {
                    title: 'Vai trò',
                    dataIndex: 'role',
                    render: (role: string) => (
                      <Tag color={role === 'ADMIN' ? 'purple' : role === 'STUDENT' ? 'green' : 'magenta'}>
                        {role === 'ADMIN' ? 'Quản trị' : role === 'STUDENT' ? 'Sinh viên' : 'Doanh nghiệp'}
                      </Tag>
                    ),
                  },
                  {
                    title: 'Ngày tạo',
                    dataIndex: 'created_at',
                    render: (date: string) => new Date(date).toLocaleDateString('vi-VN'),
                  },
                ])}
              />
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
