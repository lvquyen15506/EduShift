'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Alert, Button, Empty, Skeleton, Tag } from 'antd';
import {
  BellOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { formatDateTime } from '@/lib/vn-time';
import AppShell from '@/components/AppShell';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import { getStoredUser } from '@/lib/auth';
import { notificationHref } from '@/lib/notification-links';
type Notification = {
  id: string;
  shift_id?: string | null;
  title: string;
  body: string;
  kind: string;
  is_read: boolean;
  created_at: string;
};
const kindMeta: Record<string, { color: string; icon: React.ReactNode }> = {
  APPLICATION: { color: 'magenta', icon: <TeamOutlined /> },
  SUCCESS: { color: 'green', icon: <CheckCircleOutlined /> },
  SHIFT: { color: 'gold', icon: <ClockCircleOutlined /> },
  INVITATION: { color: 'purple', icon: <CheckCircleOutlined /> },
  MATCH: { color: 'magenta', icon: <CalendarOutlined /> },
  FOLLOWED_EMPLOYER: { color: 'magenta', icon: <CalendarOutlined /> },
  ATTENDANCE: { color: 'blue', icon: <ClockCircleOutlined /> },
};
export default function Notifications() {
  const [rows, setRows] = useState<Notification[] | null>(() =>
    lastAnswer<Notification[]>('/api/notifications'),
  );
  const [error, setError] = useState('');
  const router = useRouter();
  useEffect(() => {
    api<Notification[]>('/api/notifications')
      .then(setRows)
      .catch((e) => setError(e.message));
  }, []);
  const markRead = async () => {
    try {
      await api('/api/notifications/read-all', { method: 'PATCH' });
      setRows((items) => (items ? items.map((item) => ({ ...item, is_read: true })) : items));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể cập nhật thông báo');
    }
  };
  const open = async (row: Notification) => {
    if (!row.is_read) {
      setRows((items) =>
        items ? items.map((item) => (item.id === row.id ? { ...item, is_read: true } : item)) : items,
      );
      try {
        await api('/api/notifications/' + encodeURIComponent(row.id) + '/read', { method: 'PATCH' });
      } catch {
        /* Keep optimistic state. */
      }
    }
    const href = notificationHref(getStoredUser()?.role, row);
    if (href !== '/notifications') router.push(href);
  };
  return (
    <AppShell>
      <div className="role-page notifications-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">TRUNG TÂM THÔNG BÁO</span>
            <h1>Thông báo</h1>
            <p>Cập nhật mới nhất về ca làm và hoạt động tài khoản.</p>
          </div>
          <Button onClick={markRead}>Đánh dấu đã đọc</Button>
        </div>
        {error && (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              <Button
                size="small"
                onClick={() => {
                  setError('');
                  setRows(null);
                  api<Notification[]>('/api/notifications')
                    .then(setRows)
                    .catch((e) => setError(e.message));
                }}
              >
                Thử lại
              </Button>
            }
          />
        )}
        {!rows ? (
          error ? null : (
            <Skeleton active />
          )
        ) : (
          <section className="panel notification-list">
            {rows.length ? (
              rows.map((row) => {
                const href = notificationHref(getStoredUser()?.role, row);
                const meta = kindMeta[row.kind] || { color: 'default', icon: <BellOutlined /> };
                return (
                  <button
                    type="button"
                    className={
                      'notification-row notification-row-button ' + (!row.is_read ? 'unread-row' : '')
                    }
                    key={row.id}
                    onClick={() => void open(row)}
                  >
                    <Tag color={meta.color} className="notification-icon">
                      {meta.icon}
                    </Tag>
                    <span>
                      <b>{row.title}</b>
                      <p>{row.body}</p>
                      <small>{formatDateTime(row.created_at)}</small>
                      {href !== '/notifications' && (
                        <span className="notification-row-link">
                          {href === '/student/shifts' ? 'Xem các ca đang tuyển' : 'Xem chi tiết'} →
                        </span>
                      )}
                    </span>
                    {!row.is_read && <span className="unread-dot" />}
                  </button>
                );
              })
            ) : (
              <Empty description="Bạn đã cập nhật mọi thứ" />
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
