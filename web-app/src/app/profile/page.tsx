'use client';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Avatar, Button, Card, Input, Modal, Skeleton, Tabs } from 'antd';
import {
  CameraOutlined,
  DeleteOutlined,
  DownloadOutlined,
  LogoutOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import ChangePasswordForm from '@/components/account/ChangePasswordForm';
import { isValidTaxCode, TAX_CODE_RULE_MESSAGE } from '@/lib/tax-code';
import { api, authHeaders, mediaUrl } from '@/lib/api';
import { API_URL, clearSession, updateStoredUser } from '@/lib/auth';

type Role = 'STUDENT' | 'EMPLOYER' | 'ADMIN';
type Account = {
  id: string;
  role: Role;
  username: string | null;
  email: string | null;
  avatar_url: string | null;
  profile: {
    full_name?: string;
    company_name?: string;
    phone?: string;
    university?: string;
    major?: string;
    skills?: string;
    address?: string;
    tax_code?: string | null;
    is_simulated?: boolean;
  } | null;
};
const roleFields: Record<Role, { key: string; label: string; max: number; required?: boolean }[]> = {
  STUDENT: [
    { key: 'full_name', label: 'Họ và tên', max: 150, required: true },
    { key: 'phone', label: 'Số điện thoại', max: 30 },
    { key: 'university', label: 'Trường học', max: 200 },
    { key: 'major', label: 'Ngành học', max: 200 },
    { key: 'skills', label: 'Kỹ năng', max: 1000 },
  ],
  EMPLOYER: [
    { key: 'company_name', label: 'Tên doanh nghiệp', max: 200, required: true },
    { key: 'phone', label: 'Số điện thoại', max: 30 },
    { key: 'address', label: 'Địa chỉ', max: 300 },
    { key: 'tax_code', label: 'Mã số thuế', max: 20 },
  ],
  ADMIN: [],
};
function remember(account: Account) {
  updateStoredUser(account as unknown as Record<string, unknown>);
}
async function cropAvatar(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('Chọn ảnh JPG, PNG hoặc WebP.');
  if (file.size > 8_000_000) throw new Error('Ảnh gốc cần nhỏ hơn 8 MB.');
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Trình duyệt không thể xử lý ảnh này.');
    const side = Math.min(image.width, image.height);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 320, 320);
    context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 320, 320);
    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    image.close();
  }
}

/** Lists typed as "a,b ,c" are shown and saved as "a, b, c". */
function tidy(key: string, value: string): string {
  if (key !== 'skills') return value;
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');
}

export default function ProfilePage() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<Account>('/api/auth/me')
      .then((data) => {
        setAccount(data);
        const values: Record<string, string> = { username: data.username || '', email: data.email || '' };
        for (const field of roleFields[data.role]) {
          const value = data.profile?.[field.key as keyof NonNullable<Account['profile']>];
          values[field.key] = typeof value === 'string' ? tidy(field.key, value) : '';
        }
        setFields(values);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : 'Không tải được hồ sơ.'))
      .finally(() => setLoading(false));
  }, []);

  const saved = (data: Account, message: string) => {
    setAccount(data);
    remember(data);
    setError('');
    setSuccess(message);
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!account) return;
    if (fields.tax_code?.trim() && !isValidTaxCode(fields.tax_code)) {
      setSuccess('');
      setError(TAX_CODE_RULE_MESSAGE);
      return;
    }
    setSaving(true);
    setError('');
    setSuccess('');
    const payload: Record<string, string | null> = {
      username: fields.username?.trim() || null,
      email: fields.email?.trim() || null,
    };
    for (const field of roleFields[account.role])
      payload[field.key] = tidy(field.key, fields[field.key]?.trim() || '');
    try {
      saved(
        await api<Account>('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(payload) }),
        'Thông tin cá nhân đã được lưu.',
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không lưu được thông tin.');
    } finally {
      setSaving(false);
    }
  };
  const changeAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAvatarSaving(true);
    setError('');
    setSuccess('');
    try {
      const avatar_data = await cropAvatar(file);
      saved(
        await api<Account>('/api/auth/avatar', { method: 'PATCH', body: JSON.stringify({ avatar_data }) }),
        'Ảnh đại diện đã được cập nhật.',
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không cập nhật được ảnh đại diện.');
    } finally {
      setAvatarSaving(false);
    }
  };
  const removeAvatar = async () => {
    setAvatarSaving(true);
    setError('');
    setSuccess('');
    try {
      saved(
        await api<Account>('/api/auth/avatar', {
          method: 'PATCH',
          body: JSON.stringify({ avatar_data: null }),
        }),
        'Đã xóa ảnh đại diện.',
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không xóa được ảnh đại diện.');
    } finally {
      setAvatarSaving(false);
    }
  };
  const logoutAllDevices = async () => {
    setLoggingOutAll(true);
    setError('');
    setSuccess('');
    try {
      await api('/api/auth/logout-all', { method: 'POST' });
      clearSession();
      router.replace('/login');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể đăng xuất khỏi các thiết bị.');
      setLoggingOutAll(false);
    }
  };
  const exportData = async () => {
    setExporting(true);
    setError('');
    setSuccess('');
    try {
      const response = await fetch(`${API_URL}/api/me/export`, { headers: authHeaders(), cache: 'no-store' });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(typeof data.detail === 'string' ? data.detail : 'Không tải được dữ liệu.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'edushift-du-lieu-cua-toi.json';
      link.click();
      URL.revokeObjectURL(url);
      setSuccess('Đã tải dữ liệu của bạn.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu.');
    } finally {
      setExporting(false);
    }
  };
  const deleteAccount = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await api('/api/me', { method: 'DELETE', body: JSON.stringify({ password: deletePassword }) });
      clearSession();
      window.location.replace('/');
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : 'Không xoá được tài khoản.');
      setDeleting(false);
    }
  };
  const name =
    account?.profile?.full_name ||
    account?.profile?.company_name ||
    account?.username ||
    account?.email ||
    'Tài khoản';
  const initials = name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(-2)
    .toUpperCase();
  const roleLabel =
    account?.role === 'STUDENT'
      ? 'Sinh viên'
      : account?.role === 'EMPLOYER'
        ? 'Doanh nghiệp'
        : 'Quản trị viên';

  return (
    <AppShell>
      <div className="profile-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">TÀI KHOẢN / HỒ SƠ</span>
            <h1>Hồ sơ cá nhân</h1>
            <p>Cập nhật thông tin và ảnh đại diện của bạn.</p>
          </div>
        </div>
        {error && <Alert type="error" showIcon title={error} className="profile-alert" />}
        {success && <Alert type="success" showIcon title={success} className="profile-alert" />}
        {loading ? (
          <Skeleton active />
        ) : (
          account && (
            <div className="profile-grid">
              <Card className="profile-avatar-card">
                <div className="profile-avatar-banner" aria-hidden="true">
                  ✦
                </div>
                <Avatar size={112} src={mediaUrl(account.avatar_url)} className="profile-avatar">
                  {initials}
                </Avatar>
                <h2>{name}</h2>
                <p className="profile-role">{roleLabel}</p>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={changeAvatar}
                  className="profile-file-input"
                  aria-label="Chọn ảnh đại diện"
                />
                <Button
                  icon={<CameraOutlined />}
                  loading={avatarSaving}
                  onClick={() => fileRef.current?.click()}
                >
                  Đổi ảnh đại diện
                </Button>
                {account.avatar_url && (
                  <Button
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    disabled={avatarSaving}
                    onClick={removeAvatar}
                  >
                    Xóa ảnh
                  </Button>
                )}
                <small>Ảnh JPG, PNG hoặc WebP. Ảnh sẽ được cắt vuông trước khi lưu.</small>
              </Card>
              <Card className="profile-form-card">
                <Tabs
                  className="profile-tabs"
                  items={[
                    {
                      key: 'info',
                      label: 'Thông tin',
                      children: (
                        <>
                          <form onSubmit={save}>
                            <h2 style={{ marginTop: 0 }}>Thông tin tài khoản</h2>
                            <div className="profile-form-row">
                              <label>
                                Tên đăng nhập
                                <input
                                  value={fields.username || ''}
                                  maxLength={80}
                                  onChange={(event) => setFields({ ...fields, username: event.target.value })}
                                />
                              </label>
                              <label>
                                Email
                                <input
                                  type="email"
                                  value={fields.email || ''}
                                  onChange={(event) => setFields({ ...fields, email: event.target.value })}
                                />
                              </label>
                            </div>
                            {roleFields[account.role].length > 0 && (
                              <h2>
                                {account.role === 'STUDENT'
                                  ? 'Thông tin sinh viên'
                                  : 'Thông tin doanh nghiệp'}
                              </h2>
                            )}
                            <div className="profile-form-row">
                              {roleFields[account.role]
                                .filter((field) => field.key !== 'tax_code' || !account.profile?.is_simulated)
                                .map((field) => (
                                  <label key={field.key}>
                                    {field.label}
                                    <input
                                      value={fields[field.key] || ''}
                                      maxLength={field.max}
                                      required={field.required}
                                      onChange={(event) =>
                                        setFields({ ...fields, [field.key]: event.target.value })
                                      }
                                    />
                                  </label>
                                ))}
                            </div>
                            <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={saving}>
                              Lưu thay đổi
                            </Button>
                          </form>
                        </>
                      ),
                    },
                    {
                      key: 'security',
                      label: 'Bảo mật',
                      children: (
                        <>
                          <ChangePasswordForm />
                          <div
                            className="profile-security-section"
                            style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid var(--line)' }}
                          >
                            <h2 style={{ marginTop: 0 }}>Bảo mật phiên đăng nhập</h2>
                            <p style={{ margin: '0 0 14px', color: 'var(--muted)', fontSize: 13 }}>
                              Đăng xuất tài khoản khỏi tất cả trình duyệt và thiết bị di động đang hoạt động.
                            </p>
                            <Button
                              danger
                              icon={<LogoutOutlined />}
                              loading={loggingOutAll}
                              onClick={() => {
                                void logoutAllDevices();
                              }}
                            >
                              Đăng xuất mọi thiết bị
                            </Button>
                          </div>
                        </>
                      ),
                    },
                    {
                      key: 'data',
                      label: 'Dữ liệu & tài khoản',
                      children: (
                        <>
                          <div className="profile-security-section" style={{ marginTop: 0 }}>
                            <h2 style={{ marginTop: 0 }}>Dữ liệu cá nhân</h2>
                            <p style={{ margin: '0 0 14px', color: 'var(--muted)', fontSize: 13 }}>
                              Tải về bản sao dữ liệu của bạn (JSON) theo quyền truy cập dữ liệu cá nhân.
                            </p>
                            <Button
                              icon={<DownloadOutlined />}
                              loading={exporting}
                              onClick={() => {
                                void exportData();
                              }}
                            >
                              Tải dữ liệu của tôi
                            </Button>
                          </div>
                          <div
                            className="profile-danger-zone"
                            style={{
                              marginTop: 24,
                              padding: 16,
                              border: '1px solid #ff4d4f',
                              borderRadius: 10,
                            }}
                          >
                            <h2 style={{ marginTop: 0, color: '#cf1322' }}>Vùng nguy hiểm</h2>
                            <p style={{ margin: '0 0 14px', color: 'var(--muted)', fontSize: 13 }}>
                              Xoá tài khoản sẽ xoá thông tin cá nhân, ảnh, lịch và thông báo, rồi đăng xuất
                              mọi thiết bị. Lịch sử ca và đánh giá được giữ ở dạng ẩn danh. Hành động này
                              không thể hoàn tác.
                            </p>
                            <Button
                              danger
                              type="primary"
                              icon={<DeleteOutlined />}
                              onClick={() => {
                                setDeletePassword('');
                                setDeleteError('');
                                setDeleteOpen(true);
                              }}
                            >
                              Xoá tài khoản
                            </Button>
                          </div>
                        </>
                      ),
                    },
                  ]}
                />
                <Modal
                  title="Xoá tài khoản vĩnh viễn?"
                  open={deleteOpen}
                  okText="Xoá tài khoản"
                  cancelText="Huỷ"
                  okButtonProps={{ danger: true, disabled: !deletePassword, loading: deleting }}
                  cancelButtonProps={{ disabled: deleting }}
                  onCancel={() => setDeleteOpen(false)}
                  onOk={() => {
                    void deleteAccount();
                  }}
                >
                  <p>
                    Nhập mật khẩu hiện tại để xác nhận. Bạn sẽ không thể đăng nhập lại bằng tài khoản này.
                  </p>
                  <Input.Password
                    autoComplete="current-password"
                    placeholder="Mật khẩu hiện tại"
                    value={deletePassword}
                    onChange={(event) => setDeletePassword(event.target.value)}
                    onPressEnter={() => {
                      if (deletePassword) void deleteAccount();
                    }}
                  />
                  {deleteError && (
                    <Alert style={{ marginTop: 12 }} type="error" showIcon title={deleteError} />
                  )}
                </Modal>
              </Card>
            </div>
          )
        )}
      </div>
    </AppShell>
  );
}
