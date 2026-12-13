'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Drawer,
  Empty,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Table,
  Tag,
  message,
} from 'antd';
import AppShell from '@/components/AppShell';
import FinanceTabs from '@/components/admin/FinanceTabs';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import { formatVnd } from '@/lib/money';
import { labelledColumns } from '@/lib/table-cards';

type Row = {
  employer_id: string;
  company_name: string;
  display_name: string;
  username: string;
  email: string | null;
  is_simulated: boolean;
  balance: number;
  total_in: number;
  total_spent: number;
};
type Entry = {
  id: string;
  kind: string;
  label: string;
  amount: number;
  balance_after: number;
  note: string | null;
  created_at: string;
  actor_username: string | null;
};
type Detail = { employer_id: string; display_name: string; balance: number; transactions: Entry[] };

const when = (value: string) => new Date(/[zZ]$/.test(value) ? value : value + 'Z').toLocaleString('vi-VN');

type Wallets = { total_balance: number; employers: Row[] };
export default function AdminWallets() {
  const [rows, setRows] = useState<Row[] | null>(
    () => lastAnswer<Wallets>('/api/admin/wallets?q=')?.employers ?? null,
  );
  const [total, setTotal] = useState(() => lastAnswer<Wallets>('/api/admin/wallets?q=')?.total_balance ?? 0);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [adjusting, setAdjusting] = useState<Row | null>(null);
  const [direction, setDirection] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [amount, setAmount] = useState<number | null>(100_000);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, holder] = message.useMessage();

  const load = useCallback(async () => {
    try {
      const data = await api<Wallets>('/api/admin/wallets?q=' + encodeURIComponent(query.trim()));
      setRows(data.employers);
      setTotal(data.total_balance);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được số dư');
    }
  }, [query]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and when the search changes
    void load();
  }, [load]);

  async function openDetail(row: Row) {
    try {
      setDetail(await api<Detail>(`/api/admin/employers/${row.employer_id}/wallet`));
    } catch (e) {
      msg.error(e instanceof Error ? e.message : 'Không tải được lịch sử');
    }
  }
  function openAdjust(row: Row) {
    setAdjusting(row);
    setDirection('CREDIT');
    setAmount(100_000);
    setReason('');
  }
  const canSave =
    amount !== null &&
    amount >= 1000 &&
    reason.trim().length >= 3 &&
    !(direction === 'DEBIT' && adjusting && amount > adjusting.balance);
  async function save() {
    if (!adjusting || !canSave) return;
    setSaving(true);
    try {
      const updated = await api<Detail>(`/api/admin/employers/${adjusting.employer_id}/wallet/adjust`, {
        method: 'POST',
        body: JSON.stringify({ direction, amount, reason: reason.trim() }),
      });
      msg.success(
        `${direction === 'CREDIT' ? 'Đã cộng' : 'Đã trừ'} ${formatVnd(amount ?? 0)}. Số dư mới ${formatVnd(updated.balance)}`,
      );
      setAdjusting(null);
      if (detail?.employer_id === updated.employer_id) setDetail(updated);
      await load();
    } catch (e) {
      msg.error(e instanceof Error ? e.message : 'Không thể cập nhật số dư');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      {holder}
      <div className="role-page admin-page">
        <FinanceTabs />
        <div className="role-heading">
          <div>
            <span className="eyebrow">QUẢN TRỊ / SỐ DƯ DOANH NGHIỆP</span>
            <h1>Số dư doanh nghiệp</h1>
            <p>Cộng hoặc trừ tiền cho doanh nghiệp. Mỗi lần thay đổi phải ghi lý do và được lưu vết.</p>
          </div>
          <span className="wallet-admin-total">
            Tổng số dư đang giữ hộ: <b>{formatVnd(total)}</b>
          </span>
        </div>
        {error && <Alert type="error" title={error} style={{ marginBottom: 20 }} />}
        <Card className="admin-table-card">
          <Input.Search
            allowClear
            placeholder="Tìm doanh nghiệp (tên, username, email)"
            aria-label="Tìm doanh nghiệp"
            style={{ maxWidth: 360, marginBottom: 16 }}
            onSearch={setQuery}
          />
          <Table
            className="table-cards"
            rowKey="employer_id"
            loading={!rows && !error}
            dataSource={rows ?? []}
            scroll={{ x: 820 }}
            locale={{ emptyText: <Empty description="Không có doanh nghiệp" /> }}
            columns={labelledColumns([
              {
                title: 'Doanh nghiệp',
                dataIndex: 'company_name',
                render: (name: string, row: Row) => (
                  <div>
                    <b>{name}</b> {row.is_simulated && <Tag color="purple">Mô phỏng</Tag>}
                    <div style={{ color: 'var(--muted)', fontSize: 12.5 }}>{row.email ?? row.username}</div>
                  </div>
                ),
              },
              {
                title: 'Số dư',
                dataIndex: 'balance',
                render: (value: number) => <b>{formatVnd(value)}</b>,
              },
              { title: 'Đã nạp và được cộng', dataIndex: 'total_in', render: formatVnd },
              { title: 'Đã dùng mua gói', dataIndex: 'total_spent', render: formatVnd },
              {
                title: 'Thao tác',
                render: (_: unknown, row: Row) => (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Button type="primary" onClick={() => openAdjust(row)}>
                      Cộng / trừ tiền
                    </Button>
                    <Button onClick={() => void openDetail(row)}>Lịch sử</Button>
                  </div>
                ),
              },
            ])}
          />
        </Card>
        <Modal
          title={adjusting ? `Điều chỉnh số dư · ${adjusting.company_name}` : ''}
          open={Boolean(adjusting)}
          onCancel={() => setAdjusting(null)}
          onOk={() => void save()}
          okText={direction === 'CREDIT' ? 'Cộng tiền' : 'Trừ tiền'}
          okButtonProps={{ disabled: !canSave, danger: direction === 'DEBIT', loading: saving }}
          cancelText="Huỷ"
        >
          {adjusting && (
            <div style={{ display: 'grid', gap: 14 }}>
              <p style={{ margin: 0 }}>
                Số dư hiện tại: <b>{formatVnd(adjusting.balance)}</b>
              </p>
              <Segmented
                block
                value={direction}
                onChange={(value) => setDirection(value as 'CREDIT' | 'DEBIT')}
                options={[
                  { label: 'Cộng tiền', value: 'CREDIT' },
                  { label: 'Trừ tiền', value: 'DEBIT' },
                ]}
              />
              <InputNumber<number>
                aria-label="Số tiền"
                value={amount}
                min={0}
                max={100_000_000}
                step={10_000}
                style={{ width: '100%' }}
                formatter={(value) => (value ? Number(value).toLocaleString('vi-VN') : '')}
                parser={(value) => Number((value ?? '').replace(/\D/g, '')) || 0}
                suffix="₫"
                onChange={setAmount}
              />
              {direction === 'DEBIT' && amount !== null && amount > adjusting.balance && (
                <Alert type="warning" showIcon title="Số tiền trừ lớn hơn số dư hiện có" />
              )}
              <Input.TextArea
                aria-label="Lý do"
                placeholder="Lý do (bắt buộc), ví dụ: khuyến mãi khai trương, hoàn tiền chuyển khoản"
                maxLength={500}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              {amount !== null && amount >= 1000 && (
                <small style={{ color: 'var(--muted)' }}>
                  Số dư sau khi {direction === 'CREDIT' ? 'cộng' : 'trừ'}:{' '}
                  <b>{formatVnd(adjusting.balance + (direction === 'CREDIT' ? amount : -amount))}</b>
                </small>
              )}
            </div>
          )}
        </Modal>
        <Drawer
          title={detail ? `Lịch sử số dư · ${detail.display_name}` : ''}
          open={Boolean(detail)}
          onClose={() => setDetail(null)}
          size={560}
        >
          {detail && (
            <>
              <p>
                Số dư hiện tại: <b>{formatVnd(detail.balance)}</b>
              </p>
              <Table
                className="table-cards"
                rowKey="id"
                size="small"
                pagination={{ pageSize: 20, hideOnSinglePage: true }}
                dataSource={detail.transactions}
                locale={{ emptyText: <Empty description="Chưa có biến động" /> }}
                columns={labelledColumns([
                  { title: 'Thời gian', dataIndex: 'created_at', render: when },
                  {
                    title: 'Loại',
                    dataIndex: 'label',
                    render: (label: string, row: Entry) => (
                      <div>
                        {label}
                        {(row.note || row.actor_username) && (
                          <div style={{ color: 'var(--muted)', fontSize: 12 }}>
                            {[row.note, row.actor_username && 'bởi ' + row.actor_username]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </div>
                    ),
                  },
                  {
                    title: 'Số tiền',
                    dataIndex: 'amount',
                    render: (value: number) => (
                      <b style={{ color: value > 0 ? 'var(--green)' : 'var(--ink)' }}>
                        {value > 0 ? '+' : '−'}
                        {formatVnd(Math.abs(value))}
                      </b>
                    ),
                  },
                  { title: 'Số dư sau', dataIndex: 'balance_after', render: formatVnd },
                ])}
              />
            </>
          )}
        </Drawer>
      </div>
    </AppShell>
  );
}
