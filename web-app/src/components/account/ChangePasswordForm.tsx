'use client';

import { useState, type FormEvent } from 'react';
import { Alert, Button, Input } from 'antd';
import { KeyOutlined } from '@ant-design/icons';
import { api, ApiError } from '@/lib/api';
import { setSession, type AuthSessionResponse } from '@/lib/auth';
import { isValidNewPassword, PASSWORD_RULE_MESSAGE } from '@/lib/password';

type FieldErrors = { current?: string; next?: string; confirm?: string };

/** Change the signed-in user's password. The server signs out every other device. */
export default function ChangePasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState(false);
  const [saving, setSaving] = useState(false);

  function validate(): FieldErrors {
    const found: FieldErrors = {};
    if (!current) found.current = 'Nhập mật khẩu hiện tại.';
    if (!isValidNewPassword(next)) found.next = PASSWORD_RULE_MESSAGE;
    else if (next === current) found.next = 'Mật khẩu mới phải khác mật khẩu hiện tại.';
    if (confirm !== next) found.confirm = 'Mật khẩu xác nhận không khớp.';
    return found;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSuccess(false);
    setFormError('');
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const session = await api<AuthSessionResponse>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: current, new_password: next, client: 'web' }),
      });
      // The server revoked every session and issued a new one for this device.
      setSession(session);
      setCurrent('');
      setNext('');
      setConfirm('');
      setSuccess(true);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Không đổi được mật khẩu.';
      if (cause instanceof ApiError && cause.status === 403) setErrors({ current: message });
      else if (cause instanceof ApiError && cause.status === 422) setErrors({ next: message });
      else setFormError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="profile-security-section"
      style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid var(--line)' }}
    >
      <h2 style={{ marginTop: 0 }}>Đổi mật khẩu</h2>
      <p style={{ margin: '0 0 14px', color: 'var(--muted)', fontSize: 13 }}>
        Sau khi đổi, các thiết bị khác sẽ bị đăng xuất. Thiết bị này vẫn giữ đăng nhập.
      </p>
      {success && (
        <Alert
          type="success"
          showIcon
          title="Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất."
          style={{ marginBottom: 14 }}
        />
      )}
      {formError && <Alert type="error" showIcon title={formError} style={{ marginBottom: 14 }} />}
      <form className="profile-password-form" onSubmit={submit} noValidate>
        <PasswordField
          id="current-password"
          label="Mật khẩu hiện tại"
          autoComplete="current-password"
          value={current}
          error={errors.current}
          onChange={setCurrent}
        />
        <PasswordField
          id="new-password"
          label="Mật khẩu mới"
          autoComplete="new-password"
          value={next}
          error={errors.next}
          hint={PASSWORD_RULE_MESSAGE}
          onChange={setNext}
        />
        <PasswordField
          id="confirm-password"
          label="Nhập lại mật khẩu mới"
          autoComplete="new-password"
          value={confirm}
          error={errors.confirm}
          onChange={setConfirm}
        />
        <Button type="primary" htmlType="submit" icon={<KeyOutlined />} loading={saving}>
          Đổi mật khẩu
        </Button>
      </form>
    </div>
  );
}

function PasswordField({
  id,
  label,
  value,
  error,
  hint,
  autoComplete,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  hint?: string;
  autoComplete: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <Input.Password
        id={id}
        value={value}
        autoComplete={autoComplete}
        status={error ? 'error' : undefined}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? id + '-note' : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {(error || hint) && (
        <small
          id={id + '-note'}
          role={error ? 'alert' : undefined}
          style={{ color: error ? '#cf1322' : 'var(--muted)' }}
        >
          {error || hint}
        </small>
      )}
    </div>
  );
}
