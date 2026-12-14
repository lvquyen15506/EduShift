'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Modal,
  Select,
  Table,
  Tag,
  message,
} from 'antd';
import { labelledColumns } from '@/lib/table-cards';
import AppShell from '@/components/AppShell';
import FinanceTabs from '@/components/admin/FinanceTabs';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';

type Payment = {
  id: string;
  order_code: string | null;
  is_mock: boolean;
  kind: 'PLAN' | 'TOPUP';
  paid_with_balance: boolean;
  employer_name: string | null;
  employer_email: string | null;
  plan_name: string;
  amount: number;
  post_limit: number | null;
  duration_days: number;
  status: string;
  method: string | null;
  created_at: string;
  expires_at: string | null;
  confirmed_at: string | null;
  revoked_at: string | null;
  revoked_by_username: string | null;
  revoke_reason: string | null;
  provider_event_id: string | null;
};
const STATUS: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Đang chờ', color: 'blue' },
  SUCCEEDED: { label: 'Thành công', color: 'green' },
  FAILED: { label: 'Thất bại', color: 'red' },
  CANCELLED: { label: 'Đã huỷ', color: 'default' },
  EXPIRED: { label: 'Hết hạn', color: 'orange' },
};
const METHODS: Record<string, string> = {
  QR: 'Mã QR',
  CARD: 'Thẻ',
  WALLET: 'Ví điện tử',
  BALANCE: 'Số dư EduShift',
};
const KINDS = [
  { value: 'PLAN', label: 'Mua gói' },
  { value: 'TOPUP', label: 'Nạp số dư' },
];
const money = (value: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);
const when = (value: string | null) =>
  value ? new Date(/[zZ]$/.test(value) ? value : value + 'Z').toLocaleString('vi-VN') : '—';

function StatusTag({ row }: { row: Payment }) {
  const meta = STATUS[row.status] ?? { label: row.status, color: 'default' };
  return (
    <>
      <Tag color={meta.color}>{meta.label}</Tag>
      {row.revoked_at && <Tag color="volcano">Đã thu hồi</Tag>}
      {row.paid_with_balance && <Tag color="magenta">Trả bằng số dư</Tag>}
      {row.is_mock && <Tag color="purple">Thanh toán thử</Tag>}
    </>
  );
}

export default function AdminPayments() {
  const [rows, setRows] = useState<Payment[] | null>(() => lastAnswer<Payment[]>('/api/admin/payments?'));
  const [error, setError] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [kind, setKind] = useState<string | undefined>();
  const [employer, setEmployer] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selected, setSelected] = useState<Payment | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, holder] = message.useMessage();
  const [modal, modalHolder] = Modal.useModal();

  const load = useCallback(async () => {
    const query = new URLSearchParams();
    if (status) query.set('status', status);
    if (kind) query.set('kind', kind);
    if (employer.trim()) query.set('employer', employer.trim());
    if (dateFrom) query.set('date_from', dateFrom);
    if (dateTo) query.set('date_to', dateTo);
    try {
      setRows(await api<Payment[]>('/api/admin/payments?' + query.toString()));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể tải giao dịch');
    }
  }, [status, kind, employer, dateFrom, dateTo]);
  useEffect(() => {
    // Fetch on mount and whenever a filter changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function confirmRevoke(row: Payment) {
    setReason('');
    modal.confirm({
      title: row.kind === 'TOPUP' ? 'Thu hồi khoản nạp?' : 'Thu hồi gói đã cấp?',
      content: (
        <div>
          <p>
            {row.kind === 'TOPUP'
              ? `Trừ lại ${money(row.amount)} khỏi số dư của ${row.employer_name}. Chỉ làm được khi số dư còn đủ.`
              : `Gói ${row.plan_name} của ${row.employer_name} sẽ bị thu hồi.`}
            {row.paid_with_balance ? ' Số tiền được hoàn lại vào số dư.' : ''} Hành động được ghi lại kèm tên
            quản trị viên và thời điểm, và không thể hoàn tác.
          </p>
          <Input.TextArea
            aria-label="Lý do thu hồi"
            placeholder="Lý do (không bắt buộc)"
            maxLength={500}
            rows={3}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      ),
      okText: row.kind === 'TOPUP' ? 'Thu hồi khoản nạp' : 'Thu hồi gói',
      okButtonProps: { danger: true },
      cancelText: 'Không',
      onOk: async () => {
        setBusy(true);
        try {
          const updated = await api<Payment>('/api/admin/payments/' + row.id + '/revoke', {
            method: 'POST',
            body: JSON.stringify({ reason }),
          });
          setSelected(updated);
          await load();
          msg.success(row.kind === 'TOPUP' ? 'Đã thu hồi khoản nạp' : 'Đã thu hồi gói');
        } catch (e) {
          msg.error(e instanceof Error ? e.message : 'Không thể thu hồi');
        } finally {
          setBusy(false);
        }
      },
    });
  }

  return (
    <AppShell>
      {holder}
      {modalHolder}
      <div className="role-page admin-page">
        <FinanceTabs />
        <div className="role-heading">
          <div>
            <span className="eyebrow">QUẢN TRỊ / GIAO DỊCH</span>
            <h1>Giao dịch</h1>
            <p>Theo dõi đơn mua gói và nạp số dư. Giao dịch gắn nhãn “Thanh toán thử” không có tiền thật.</p>
          </div>
        </div>
        {error && <Alert type="error" title={error} />}
        <Card className="admin-table-card">
          <div
            className="admin-payment-filters"
            style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}
          >
            <Select
              allowClear
              placeholder="Trạng thái"
              aria-label="Lọc theo trạng thái"
              style={{ width: 160 }}
              value={status}
              onChange={setStatus}
              options={Object.entries(STATUS).map(([value, meta]) => ({ value, label: meta.label }))}
            />
            <Select
              allowClear
              placeholder="Loại giao dịch"
              aria-label="Lọc theo loại giao dịch"
              style={{ width: 160 }}
              value={kind}
              onChange={setKind}
              options={KINDS}
            />
            <Input
              allowClear
              placeholder="Doanh nghiệp (tên, username, email)"
              aria-label="Lọc theo doanh nghiệp"
              style={{ width: 280 }}
              value={employer}
              onChange={(e) => setEmployer(e.target.value)}
            />
            <Input
              type="date"
              aria-label="Từ ngày"
              style={{ width: 160 }}
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
            <Input
              type="date"
              aria-label="Đến ngày"
              style={{ width: 160 }}
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
          <Table
            className="table-cards"
            rowKey="id"
            loading={!rows && !error}
            dataSource={rows ?? []}
            scroll={{ x: 900 }}
            locale={{ emptyText: <Empty description="Chưa có giao dịch" /> }}
            columns={labelledColumns([
              { title: 'Mã đơn', dataIndex: 'order_code', render: (v: string | null) => v ?? '—' },
              { title: 'Doanh nghiệp', dataIndex: 'employer_name' },
              {
                title: 'Nội dung',
                dataIndex: 'plan_name',
                render: (name: string, row: Payment) => (
                  <>
                    <Tag color={row.kind === 'TOPUP' ? 'gold' : 'blue'}>
                      {row.kind === 'TOPUP' ? 'Nạp tiền' : 'Mua gói'}
                    </Tag>
                    {row.kind === 'TOPUP' ? null : name}
                  </>
                ),
              },
              { title: 'Số tiền', dataIndex: 'amount', render: money },
              { title: 'Trạng thái', render: (_: unknown, row: Payment) => <StatusTag row={row} /> },
              { title: 'Tạo lúc', dataIndex: 'created_at', render: when },
              {
                title: 'Thao tác',
                render: (_: unknown, row: Payment) => (
                  <Button onClick={() => setSelected(row)}>Chi tiết</Button>
                ),
              },
            ])}
          />
        </Card>
        <Drawer
          title="Chi tiết giao dịch"
          open={Boolean(selected)}
          onClose={() => setSelected(null)}
          size={520}
        >
          {selected && (
            <>
              {selected.is_mock && (
                <Alert
                  type="warning"
                  showIcon
                  title="Thanh toán thử – không trừ tiền thật"
                  style={{ marginBottom: 16 }}
                />
              )}
              <Descriptions column={1} size="small" bordered>
                <Descriptions.Item label="Mã đơn">{selected.order_code ?? '—'}</Descriptions.Item>
                <Descriptions.Item label="Trạng thái">
                  <StatusTag row={selected} />
                </Descriptions.Item>
                <Descriptions.Item label="Doanh nghiệp">
                  {selected.employer_name} ({selected.employer_email ?? '—'})
                </Descriptions.Item>
                <Descriptions.Item label={selected.kind === 'TOPUP' ? 'Loại' : 'Gói'}>
                  {selected.kind === 'TOPUP'
                    ? 'Nạp số dư'
                    : `${selected.plan_name} · ${selected.post_limit} lượt / ${selected.duration_days} ngày`}
                </Descriptions.Item>
                <Descriptions.Item label="Số tiền">{money(selected.amount)}</Descriptions.Item>
                <Descriptions.Item label="Phương thức">
                  {selected.method ? (METHODS[selected.method] ?? selected.method) : '—'}
                </Descriptions.Item>
                <Descriptions.Item label="Tạo lúc">{when(selected.created_at)}</Descriptions.Item>
                <Descriptions.Item label="Hết hạn đơn">{when(selected.expires_at)}</Descriptions.Item>
                <Descriptions.Item label="Xác nhận lúc">{when(selected.confirmed_at)}</Descriptions.Item>
                <Descriptions.Item label="Mã sự kiện">{selected.provider_event_id ?? '—'}</Descriptions.Item>
                {selected.revoked_at && (
                  <Descriptions.Item label="Thu hồi">
                    {when(selected.revoked_at)} bởi {selected.revoked_by_username ?? '—'}
                    {selected.revoke_reason ? ` · ${selected.revoke_reason}` : ''}
                  </Descriptions.Item>
                )}
              </Descriptions>
              {selected.status === 'SUCCEEDED' && !selected.revoked_at && (
                <Button
                  danger
                  loading={busy}
                  style={{ marginTop: 16 }}
                  onClick={() => confirmRevoke(selected)}
                >
                  {selected.kind === 'TOPUP' ? 'Thu hồi khoản nạp' : 'Thu hồi gói'}
                </Button>
              )}
            </>
          )}
        </Drawer>
      </div>
    </AppShell>
  );
}
