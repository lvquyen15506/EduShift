'use client';
import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Dropdown,
  Empty,
  Form,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import { labelledColumns } from '@/lib/table-cards';
import { MoreOutlined } from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import { roleLabel } from '@/lib/admin-labels';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import { isValidTaxCode, TAX_CODE_RULE_MESSAGE } from '@/lib/tax-code';
import { isValidNewPassword, PASSWORD_RULE_MESSAGE } from '@/lib/password';

type User = {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  role: string;
  created_at: string;
  is_verified: boolean | null;
  tax_code: string | null;
  is_simulated: boolean;
  is_active: boolean;
  deleted_at: string | null;
};

type Approval = '' | 'pending' | 'verified';

/** A business an admin still has to check: not approved yet, and not removed. */
const awaitingApproval = (row: User) => row.role === 'EMPLOYER' && !row.is_verified && !row.deleted_at;

const canVerify = (row: User) => row.is_verified || Boolean(row.tax_code) || row.is_simulated;
/** Accounts shown per page in the phone card list; the desktop table pages by itself. */
const CARD_PAGE = 10;

export default function AdminUsers() {
  const [cardPage, setCardPage] = useState(1);
  const [rows, setRows] = useState<User[]>(() => lastAnswer<User[]>('/api/admin/users') ?? []);
  const [loading, setLoading] = useState(() => !lastAnswer('/api/admin/users'));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [approval, setApproval] = useState<Approval>('');
  const [editing, setEditing] = useState<User | null>(null);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const formRole = Form.useWatch('role', form);
  const formSimulated = Form.useWatch('is_simulated', form);
  const simulated = editing ? editing.is_simulated : Boolean(formSimulated);
  const [msg, holder] = message.useMessage();
  useEffect(() => {
    // The dashboard links here with ?role=EMPLOYER&approval=pending.
    const params = new URLSearchParams(window.location.search);
    const linkedRole = params.get('role') ?? '';
    const linkedApproval = params.get('approval');
    /* eslint-disable react-hooks/set-state-in-effect -- read once from the link */
    setRole(linkedRole);
    if (linkedApproval === 'pending' || linkedApproval === 'verified') setApproval(linkedApproval);
    /* eslint-enable react-hooks/set-state-in-effect */
    api<User[]>('/api/admin/users' + (linkedRole ? '?' + new URLSearchParams({ role: linkedRole }) : ''))
      .then(setRows)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  async function refresh() {
    try {
      setRows(await api<User[]>('/api/admin/users?' + new URLSearchParams({ q: query, role }).toString()));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể tải tài khoản');
    }
  }
  function show(row: User | null) {
    setEditing(row);
    form.resetFields();
    form.setFieldsValue(row ? { ...row, password: undefined } : { role: 'STUDENT', is_active: true });
    setOpen(true);
  }
  async function save() {
    let values: Record<string, unknown>;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    setBusy('form');
    try {
      await api(editing ? '/api/admin/users/' + editing.id : '/api/admin/users', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(values),
      });
      setOpen(false);
      await refresh();
      msg.success('Đã lưu tài khoản');
    } catch (e) {
      msg.error(e instanceof Error ? e.message : 'Không thể lưu tài khoản');
    } finally {
      setBusy(null);
    }
  }
  async function action(row: User, kind: 'verify' | 'active' | 'delete') {
    setBusy(row.id);
    try {
      if (kind === 'verify')
        await api('/api/admin/employers/' + row.id + '/verify', {
          method: 'PATCH',
          body: JSON.stringify({ is_verified: !row.is_verified }),
        });
      else if (kind === 'active')
        await api('/api/admin/users/' + row.id, {
          method: 'PATCH',
          body: JSON.stringify({ is_active: !row.is_active }),
        });
      else await api('/api/admin/users/' + row.id, { method: 'DELETE' });
      await refresh();
      msg.success('Đã cập nhật tài khoản');
    } catch (e) {
      msg.error(e instanceof Error ? e.message : 'Không thể cập nhật');
    } finally {
      setBusy(null);
    }
  }
  const visible = rows.filter((row) =>
    approval === 'pending'
      ? awaitingApproval(row)
      : approval === 'verified'
        ? row.role === 'EMPLOYER' && row.is_verified
        : true,
  );
  const pendingCount = rows.filter(awaitingApproval).length;
  const cardPages = Math.max(1, Math.ceil(visible.length / CARD_PAGE));
  const shownPage = Math.min(cardPage, cardPages);
  const cards = visible.slice((shownPage - 1) * CARD_PAGE, shownPage * CARD_PAGE);

  function confirmDelete(row: User) {
    Modal.confirm({
      title: 'Xóa tài khoản ' + (row.username || row.name) + '?',
      content: 'Tài khoản không đăng nhập được nữa. Lịch sử ca và giao dịch được giữ lại.',
      okText: 'Xóa tài khoản',
      okButtonProps: { danger: true },
      cancelText: 'Huỷ',
      onOk: () => action(row, 'delete'),
    });
  }

  /** Approve or revoke stays a button; the rest goes into the "⋯" menu, delete last and in red. */
  function actions(row: User) {
    if (row.deleted_at) return null;
    return (
      <Space wrap size={6}>
        {row.role === 'EMPLOYER' && (
          <Button
            size="small"
            type={row.is_verified ? 'default' : 'primary'}
            loading={busy === row.id}
            disabled={!canVerify(row)}
            title={canVerify(row) ? undefined : 'Cần mã số thuế trước khi duyệt'}
            onClick={() => void action(row, 'verify')}
          >
            {row.is_verified ? 'Thu hồi duyệt' : 'Duyệt'}
          </Button>
        )}
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              { key: 'edit', label: 'Sửa thông tin' },
              { key: 'active', label: row.is_active ? 'Khóa tài khoản' : 'Mở khóa' },
              { type: 'divider' },
              { key: 'delete', label: 'Xóa tài khoản', danger: true },
            ],
            onClick: ({ key }) => {
              if (key === 'edit') show(row);
              else if (key === 'active') void action(row, 'active');
              else confirmDelete(row);
            },
          }}
        >
          <Button
            size="small"
            icon={<MoreOutlined />}
            aria-label={'Thao tác khác với ' + (row.username || row.name)}
          />
        </Dropdown>
      </Space>
    );
  }

  function taxCode(row: User) {
    if (row.role !== 'EMPLOYER') return null;
    if (row.is_simulated) return <Tag color="purple">Mô phỏng</Tag>;
    if (!row.tax_code) return <Tag color="orange">Chưa có</Tag>;
    return (
      <Space orientation="vertical" size={0}>
        <Typography.Text copyable style={{ whiteSpace: 'nowrap' }}>
          {row.tax_code}
        </Typography.Text>
        <a href="https://tracuunnt.gdt.gov.vn" target="_blank" rel="noopener noreferrer">
          Tra cứu thuế
        </a>
      </Space>
    );
  }

  function status(row: User) {
    return (
      <Tag color={row.deleted_at ? 'default' : row.is_active ? 'green' : 'orange'}>
        {row.deleted_at ? 'Đã xóa' : row.is_active ? 'Hoạt động' : 'Đã khóa'}
      </Tag>
    );
  }

  return (
    <AppShell>
      {holder}
      <div className="role-page admin-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">QUẢN TRỊ / TÀI KHOẢN</span>
            <h1>Tài khoản hệ thống</h1>
            <p>Tìm, quản lý vai trò và xác minh doanh nghiệp.</p>
          </div>
          <Button type="primary" onClick={() => show(null)}>
            Thêm tài khoản
          </Button>
        </div>
        <Space wrap style={{ marginBottom: 18 }}>
          <Input.Search
            aria-label="Tìm theo username hoặc email"
            placeholder="Username hoặc email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onSearch={() => {
              setCardPage(1);
              void refresh();
            }}
            allowClear
          />
          <Select
            aria-label="Lọc theo vai trò"
            value={role}
            onChange={setRole}
            style={{ width: 150 }}
            options={[
              { value: '', label: 'Tất cả vai trò' },
              { value: 'STUDENT', label: 'Sinh viên' },
              { value: 'EMPLOYER', label: 'Doanh nghiệp' },
              { value: 'ADMIN', label: 'Admin' },
            ]}
          />
          <Select
            aria-label="Lọc theo trạng thái duyệt"
            value={approval}
            onChange={(value) => {
              setApproval(value);
              setCardPage(1);
            }}
            style={{ width: 190 }}
            options={[
              { value: '', label: 'Mọi trạng thái duyệt' },
              { value: 'pending', label: `Chờ duyệt (${pendingCount})` },
              { value: 'verified', label: 'Đã duyệt' },
            ]}
          />
          <Button
            onClick={() => {
              setCardPage(1);
              void refresh();
            }}
          >
            Lọc
          </Button>
        </Space>
        {error && <Alert type="error" title={error} />}
        {loading ? (
          <Skeleton active />
        ) : error && !rows.length ? null : (
          <Card className="admin-table-card">
            <div className="admin-user-cards">
              {visible.length ? (
                cards.map((row) => (
                  <div className="admin-user-card" key={row.id}>
                    <div>
                      <b>{row.name}</b>
                      <small>
                        {row.username} · {row.email}
                      </small>
                    </div>
                    <Space wrap size={6}>
                      <Tag>{roleLabel(row.role)}</Tag>
                      {status(row)}
                      {taxCode(row)}
                    </Space>
                    {actions(row)}
                  </div>
                ))
              ) : (
                <Empty description="Không có tài khoản nào khớp bộ lọc" />
              )}
              {visible.length > CARD_PAGE && (
                <Pagination
                  simple
                  align="center"
                  current={shownPage}
                  pageSize={CARD_PAGE}
                  total={visible.length}
                  onChange={(next) => {
                    setCardPage(next);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              )}
            </div>
            <Table
              className="admin-user-table"
              rowKey="id"
              dataSource={visible}
              scroll={{ x: 1100 }}
              locale={{ emptyText: <Empty description="Không có tài khoản phù hợp" /> }}
              columns={labelledColumns([
                { title: 'Tên', dataIndex: 'name' },
                { title: 'Username', dataIndex: 'username' },
                { title: 'Email', dataIndex: 'email' },
                { title: 'Mã số thuế', width: 170, render: (_: unknown, row: User) => taxCode(row) },
                { title: 'Vai trò', dataIndex: 'role', render: (v: string) => <Tag>{roleLabel(v)}</Tag> },
                { title: 'Trạng thái', render: (_: unknown, row: User) => status(row) },
                { title: 'Thao tác', width: 170, render: (_: unknown, row: User) => actions(row) },
              ])}
            />
          </Card>
        )}
        <Modal
          title={editing ? 'Sửa tài khoản' : 'Thêm tài khoản'}
          open={open}
          onOk={() => void save()}
          confirmLoading={busy === 'form'}
          onCancel={() => setOpen(false)}
          destroyOnHidden
        >
          <Form form={form} layout="vertical">
            <Form.Item name="name" label="Tên hiển thị" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="username" label="Username" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email' }]}>
              <Input />
            </Form.Item>
            {!editing && (
              <Form.Item
                name="password"
                label="Mật khẩu ban đầu"
                rules={[
                  { required: true, message: 'Vui lòng nhập mật khẩu ban đầu' },
                  {
                    validator: (_, value: string) =>
                      !value || isValidNewPassword(value)
                        ? Promise.resolve()
                        : Promise.reject(new Error(PASSWORD_RULE_MESSAGE)),
                  },
                ]}
              >
                <Input.Password placeholder="Ít nhất 8 ký tự, gồm cả chữ và số" />
              </Form.Item>
            )}
            <Form.Item name="role" label="Vai trò" rules={[{ required: true }]}>
              <Select
                options={[
                  { value: 'STUDENT', label: 'Sinh viên' },
                  { value: 'EMPLOYER', label: 'Doanh nghiệp' },
                  { value: 'ADMIN', label: 'Admin' },
                ]}
              />
            </Form.Item>
            {!editing && formRole === 'EMPLOYER' && (
              <Form.Item
                name="is_simulated"
                label="Doanh nghiệp mô phỏng"
                valuePropName="checked"
                extra="Dùng để demo, đăng ca được ngay và không cần mã số thuế. Sinh viên luôn thấy nhãn “Mô phỏng”. Không đổi lại được sau khi tạo."
              >
                <Switch />
              </Form.Item>
            )}
            {formRole === 'EMPLOYER' && !simulated && (
              <Form.Item
                name="tax_code"
                label="Mã số thuế"
                rules={[
                  {
                    validator: (_, value?: string | null) =>
                      !value?.trim() || isValidTaxCode(value)
                        ? Promise.resolve()
                        : Promise.reject(new Error(TAX_CODE_RULE_MESSAGE)),
                  },
                ]}
              >
                <Input maxLength={20} />
              </Form.Item>
            )}
            {editing && (
              <Form.Item name="is_active" label="Hoạt động" valuePropName="checked">
                <Switch />
              </Form.Item>
            )}
          </Form>
        </Modal>
      </div>
    </AppShell>
  );
}
