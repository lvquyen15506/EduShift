'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { LockOutlined, MailOutlined } from '@ant-design/icons';
import OtpCodeInput from '@/components/OtpCodeInput';
import AuthShell from '@/components/auth/AuthShell';
import { AuthField, PasswordField } from '@/components/auth/AuthFields';
import { isValidNewPassword, PASSWORD_RULE_MESSAGE } from '@/lib/password';
import styles from '@/components/auth/auth-form.module.css';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [stage, setStage] = useState<'request' | 'confirm' | 'done'>('request');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [fieldError, setFieldError] = useState<{ id: string; message: string } | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  const showFieldError = (id: string, message: string) => {
    setFieldError({ id, message });
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  };

  async function post(path: string, body: unknown) {
    const response = await fetch((process.env.NEXT_PUBLIC_API_URL || '') + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(typeof data.detail === 'string' ? data.detail : 'Không thể thực hiện yêu cầu');
  }

  async function requestCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setError('');
    setNotice('');
    setFieldError(null);
    const trimmed = email.trim();
    if (!trimmed) return showFieldError('reset-email', 'Vui lòng nhập email');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed))
      return showFieldError('reset-email', 'Email chưa đúng định dạng, ví dụ ban@example.com');
    setLoading(true);
    try {
      await post('/api/auth/password-reset/request', { email: email.trim().toLowerCase() });
      setStage('confirm');
      setNotice('Nếu email đã có tài khoản, mã OTP đã được gửi. Mã có hiệu lực trong 10 phút.');
      setResendIn(60);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Đã xảy ra lỗi');
    } finally {
      setLoading(false);
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFieldError(null);
    if (code.trim().length !== 6) {
      setError('Vui lòng nhập đủ 6 chữ số của mã xác nhận');
      document.getElementById('reset-code')?.focus();
      return;
    }
    if (!password) return showFieldError('reset-password', 'Vui lòng nhập mật khẩu mới');
    if (!isValidNewPassword(password)) return showFieldError('reset-password', PASSWORD_RULE_MESSAGE);
    setLoading(true);
    try {
      await post('/api/auth/password-reset/confirm', {
        email: email.trim().toLowerCase(),
        code,
        new_password: password,
      });
      setStage('done');
      setNotice('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Mã OTP không hợp lệ');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell variant="reset">
      <header className={styles.header}>
        <span className={styles.eyebrow}>BẢO MẬT TÀI KHOẢN</span>
        <h1 id="reset-title">Quên mật khẩu</h1>
        <p>
          {stage === 'request'
            ? 'Nhập email đã đăng ký để nhận mã xác nhận.'
            : stage === 'confirm'
              ? `Nhập mã đã gửi đến ${email} và đặt mật khẩu mới.`
              : 'Mật khẩu của bạn đã được cập nhật.'}
        </p>
      </header>
      {notice && (
        <div className={styles.notice} role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      {stage !== 'done' && (
        <form className={styles.form} onSubmit={stage === 'request' ? requestCode : confirm} noValidate>
          {stage === 'request' ? (
            <AuthField
              id="reset-email"
              label="Email"
              type="email"
              icon={<MailOutlined />}
              autoComplete="email"
              placeholder="ban@example.com"
              value={email}
              onChange={(value) => {
                setEmail(value);
                setFieldError(null);
              }}
              error={fieldError?.id === 'reset-email' ? fieldError.message : undefined}
              required
            />
          ) : (
            <>
              <OtpCodeInput id="reset-code" value={code} onChange={setCode} disabled={loading} />
              <PasswordField
                id="reset-password"
                label="Mật khẩu mới"
                icon={<LockOutlined />}
                autoComplete="new-password"
                placeholder="Tạo mật khẩu mới"
                value={password}
                onChange={(value) => {
                  setPassword(value);
                  setFieldError(null);
                }}
                error={fieldError?.id === 'reset-password' ? fieldError.message : undefined}
                showRules
                required
              />
            </>
          )}
          <button className={styles.submit} type="submit" disabled={loading}>
            {loading ? 'Đang xử lý...' : stage === 'request' ? 'Gửi mã xác nhận' : 'Đổi mật khẩu'}
          </button>
          {stage === 'confirm' && (
            <div className={styles.otpActions}>
              <button
                type="button"
                className={styles.textButton}
                disabled={loading}
                onClick={() => {
                  setStage('request');
                  setError('');
                  setNotice('');
                }}
              >
                Sửa email
              </button>
              <button
                type="button"
                className={styles.textButton}
                disabled={loading || resendIn > 0}
                onClick={() => {
                  void requestCode();
                }}
              >
                {resendIn > 0 ? `Gửi lại mã sau ${resendIn}s` : 'Gửi lại mã'}
              </button>
            </div>
          )}
        </form>
      )}
      {stage === 'done' ? (
        <div className={styles.successPanel} role="status">
          <span className={styles.successIcon} aria-hidden="true">
            ✓
          </span>
          <h2>Đổi mật khẩu thành công</h2>
          <p>Mật khẩu mới đã được lưu. Bạn có thể đăng nhập để tiếp tục.</p>
          <Link className={styles.successLink} href="/login">
            Đi đến đăng nhập
          </Link>
        </div>
      ) : (
        <p className={styles.footer}>
          <Link href="/login">Quay lại đăng nhập</Link>
        </p>
      )}
    </AuthShell>
  );
}
