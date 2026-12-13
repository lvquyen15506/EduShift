'use client';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Card, Empty, Input, Select, Skeleton, Space, Table, Tag } from 'antd';
import { labelledColumns } from '@/lib/table-cards';
import AppShell from '@/components/AppShell';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import { SHIFT_STATUS_LABELS, shiftStatus } from '@/lib/admin-labels';
import { formatDateTime, overnightEnd } from '@/lib/vn-time';
type Shift = {
  id: string;
  title: string;
  company_name: string;
  location: string;
  start_time: string;
  end_time: string;
  status: string;
  applicants: number;
};
export default function AdminShifts() {
  const [rows, setRows] = useState<Shift[] | null>(() => lastAnswer<Shift[]>('/api/admin/shifts'));
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [company, setCompany] = useState('');
  const companies = useMemo(
    () => [...new Set((rows ?? []).map((row) => row.company_name))].sort((a, b) => a.localeCompare(b, 'vi')),
    [rows],
  );
  const needle = query.trim().toLocaleLowerCase('vi');
  const visible = (rows ?? []).filter(
    (row) =>
      (!status || row.status === status) &&
      (!company || row.company_name === company) &&
      (!needle || (row.title + ' ' + row.location).toLocaleLowerCase('vi').includes(needle)),
  );
  useEffect(() => {
    api<Shift[]>('/api/admin/shifts')
      .then(setRows)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <AppShell>
      <div className="role-page admin-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">QUẢN TRỊ / CA LÀM</span>
            <h1>Toàn bộ ca làm việc</h1>
            <p>Giám sát nội dung tuyển dụng và trạng thái hoạt động.</p>
          </div>
        </div>
        {error && <Alert type="error" title={error} />}
        {!rows ? (
          error ? null : (
            <Skeleton active />
          )
        ) : (
          <>
            <Space wrap style={{ marginBottom: 18 }}>
              <Input.Search
                aria-label="Tìm theo vị trí hoặc địa điểm"
                placeholder="Vị trí hoặc địa điểm"
                allowClear
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <Select
                aria-label="Lọc theo trạng thái ca"
                value={status}
                onChange={setStatus}
                style={{ width: 170 }}
                options={[
                  { value: '', label: 'Mọi trạng thái' },
                  ...Object.entries(SHIFT_STATUS_LABELS).map(([value, item]) => ({
                    value,
                    label: item.label,
                  })),
                ]}
              />
              <Select
                aria-label="Lọc theo doanh nghiệp"
                value={company}
                onChange={setCompany}
                showSearch
                style={{ width: 220 }}
                options={[
                  { value: '', label: 'Mọi doanh nghiệp' },
                  ...companies.map((name) => ({ value: name, label: name })),
                ]}
              />
              <span className="result-count">{visible.length} ca</span>
            </Space>
            <Card className="admin-table-card">
              <Table
                className="table-cards"
                rowKey="id"
                dataSource={visible}
                scroll={{ x: 700 }}
                locale={{
                  emptyText: (
                    <Empty description={rows.length ? 'Không có ca khớp bộ lọc' : 'Chưa có ca làm việc'} />
                  ),
                }}
                columns={labelledColumns([
                  { title: 'Vị trí', dataIndex: 'title' },
                  { title: 'Doanh nghiệp', dataIndex: 'company_name' },
                  { title: 'Địa điểm', dataIndex: 'location' },
                  {
                    title: 'Bắt đầu',
                    dataIndex: 'start_time',
                    render: (start: string, row: Shift) =>
                      formatDateTime(start) + overnightEnd(start, row.end_time),
                  },
                  { title: 'Ứng viên', dataIndex: 'applicants' },
                  {
                    title: 'Trạng thái',
                    dataIndex: 'status',
                    render: (value: string) => (
                      <Tag color={shiftStatus(value).color}>{shiftStatus(value).label}</Tag>
                    ),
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
