'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Alert, Button, Empty, Input, message, Modal, Skeleton, Tag } from 'antd';
import { CalendarOutlined, EnvironmentOutlined, SearchOutlined, TeamOutlined } from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import PostShiftButton from '@/components/employer/PostShiftButton';
import { formatVnDateTime, parseApiDate } from '@/components/employer/vnTime';
import { formatShiftEnd } from '@/lib/vn-time';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';

type Shift = {
  id: string;
  title: string;
  location: string;
  start_time: string;
  end_time: string;
  status: string;
  applicants: number;
};
const labels: Record<string, string> = {
  OPEN: 'Đang tuyển',
  FULL: 'Đã đủ người',
  CLOSED: 'Đã đóng tuyển',
  DRAFT: 'Bản nháp',
};

export default function Shifts() {
  const [rows, setRows] = useState<Shift[] | null>(() => lastAnswer<Shift[]>('/api/shifts'));
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [messageApi, contextHolder] = message.useMessage();

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    api<Shift[]>('/api/shifts')
      .then((items) => {
        if (!cancelled) setRows(items);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause.message);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);
  const retry = () => {
    setError('');
    setAttempt((value) => value + 1);
  };
  const filtered = useMemo(
    () =>
      (rows || []).filter(
        (row) =>
          (filter === 'ALL' || row.status === filter) &&
          (row.title + ' ' + row.location).toLowerCase().includes(search.toLowerCase()),
      ),
    [rows, filter, search],
  );

  /** Closing stops new applications and cancels open invitations, so it asks first; reopening does not. */
  function askToggle(shift: Shift) {
    if (shift.status === 'CLOSED') {
      void toggleStatus(shift);
      return;
    }
    Modal.confirm({
      title: 'Đóng tuyển ca ' + shift.title + '?',
      content:
        'Sinh viên sẽ không ứng tuyển được nữa và các lời mời chưa trả lời bị huỷ. Ai đã nhận ca vẫn giữ ca. Bạn có thể mở lại sau.',
      okText: 'Đóng tuyển',
      cancelText: 'Giữ nguyên',
      onOk: () => toggleStatus(shift),
    });
  }

  async function toggleStatus(shift: Shift) {
    if (saving || !['OPEN', 'FULL', 'CLOSED'].includes(shift.status)) return;
    setSaving(shift.id);
    try {
      const status = shift.status === 'CLOSED' ? 'OPEN' : 'CLOSED';
      const result = await api<{ status: string }>(
        '/api/shifts/' + encodeURIComponent(shift.id) + '/status',
        { method: 'PATCH', body: JSON.stringify({ status }) },
      );
      setRows(
        (current) =>
          current?.map((item) => (item.id === shift.id ? { ...item, status: result.status } : item)) || [],
      );
      messageApi.success(
        result.status === 'OPEN'
          ? 'Đã mở lại ca'
          : result.status === 'FULL'
            ? 'Đã mở lại ca, hiện ca đã đủ người'
            : shift.status === 'FULL'
              ? 'Đã đóng tuyển ca này. Sinh viên đã nhận vẫn giữ ca.'
              : 'Đã đóng tuyển ca này',
      );
    } catch (cause) {
      messageApi.error(cause instanceof Error ? cause.message : 'Không cập nhật được ca');
    } finally {
      setSaving(null);
    }
  }

  return (
    <AppShell>
      {contextHolder}
      <div className="role-page employer-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">DOANH NGHIỆP / TUYỂN DỤNG</span>
            <h1>Ca làm việc</h1>
            <p>Tạo và theo dõi các ca làm việc đang tuyển.</p>
          </div>
          <PostShiftButton />
        </div>
        {error && (
          <Alert
            type="error"
            title={error}
            action={
              <Button size="small" onClick={retry}>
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
          <>
            <div className="toolbar">
              <div className="tabs">
                {[
                  ['ALL', 'Tất cả'],
                  ['OPEN', 'Đang tuyển'],
                  ['FULL', 'Đã đủ người'],
                  ['CLOSED', 'Đã đóng'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={filter === value ? 'active' : ''}
                    onClick={() => setFilter(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Input
                prefix={<SearchOutlined />}
                placeholder="Tìm ca làm việc..."
                aria-label="Tìm ca làm việc"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                style={{ width: 240 }}
              />
            </div>
            <section className="panel table-panel">
              <div className="table-head">
                <span>CA LÀM VIỆC</span>
                <span>THỜI GIAN</span>
                <span>ỨNG VIÊN</span>
                <span>TRẠNG THÁI</span>
                <span />
              </div>
              {filtered.length ? (
                filtered.map((shift) => (
                  <div className="table-row" key={shift.id}>
                    <div>
                      <b>{shift.title}</b>
                      <small>
                        <EnvironmentOutlined /> {shift.location}
                      </small>
                    </div>
                    <div>
                      <b>
                        <CalendarOutlined /> {formatVnDateTime(shift.start_time)}
                      </b>
                      <small>Đến {formatShiftEnd(shift.start_time, shift.end_time)}</small>
                    </div>
                    <b>
                      <TeamOutlined /> {shift.applicants}
                    </b>
                    <Tag color={shift.status === 'OPEN' ? 'green' : 'default'}>
                      {labels[shift.status] || shift.status}
                    </Tag>
                    <div className="shift-row-actions">
                      <Link href={'/candidates?shift_id=' + shift.id} className="action-button primary small">
                        Xem ứng viên
                      </Link>
                      {parseApiDate(shift.start_time) > new Date() && (
                        <Link href={'/shifts/' + shift.id + '/edit'} className="candidate-link">
                          Chỉnh sửa
                        </Link>
                      )}
                      {['OPEN', 'FULL', 'CLOSED'].includes(shift.status) && (
                        <Button
                          size="small"
                          type="text"
                          className="shift-row-toggle"
                          loading={saving === shift.id}
                          disabled={Boolean(saving)}
                          onClick={() => askToggle(shift)}
                        >
                          {shift.status === 'CLOSED' ? 'Mở lại' : 'Đóng tuyển'}
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty-table">
                  <Empty description="Không có ca phù hợp" />
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
