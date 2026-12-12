'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LockOutlined, UserOutlined } from '@ant-design/icons';
import AuthShell from '@/components/auth/AuthShell';
import { AuthField, PasswordField, focusFirstError } from '@/components/auth/AuthFields';
import styles from '@/components/auth/auth-form.module.css';
import { API_URL, setSession } from '@/lib/auth';

type LoginValues = { identifier: string; password: string };
export default function LoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values: LoginValues = { identifier: identifier.trim(), password };
    const errors = {
      'login-identifier': values.identifier ? undefined : 'Vui lòng nhập email hoặc MSSV',
      'login-password': values.password ? undefined : 'Vui lòng nhập mật khẩu',
    };
    setFieldErrors(errors);
    setError('');
    if (errors['login-identifier'] || errors['login-password']) {
      focusFirstError(errors, ['login-identifier', 'login-password']);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, client: 'web' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(typeof data.detail === 'string' && data.detail ? data.detail : 'Đăng nhập thất bại');
      setSession(data);
      const next =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('next') : null;
      const home = data.role === 'ADMIN' ? '/admin' : data.role === 'STUDENT' ? '/student' : '/dashboard';
      router.replace(
        next &&
          (data.role === 'ADMIN'
            ? next.startsWith('/admin')
            : data.role === 'STUDENT'
              ? ['/student', '/shifts', '/notifications'].some((path: string) => next.startsWith(path))
              : ['/dashboard', '/shifts', '/candidates', '/notifications'].some((path: string) =>
                  next.startsWith(path),
                ))
          ? next
          : home,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi');
    } finally {
      setLoading(false);
    }
  };
  return (
    <AuthShell variant="login">
      <header className={styles.header}>
        <span className={styles.eyebrow}>ĐĂNG NHẬP</span>
        <h1>Chào mừng trở lại</h1>
        <p>Đăng nhập để xem ca làm và lịch học của bạn.</p>
      </header>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      <form className={styles.form} onSubmit={handleLogin} noValidate>
        <AuthField
          id="login-identifier"
          label="Email hoặc MSSV"
          icon={<UserOutlined />}
          placeholder="ban@example.com hoặc 261800009"
          autoComplete="username"
          value={identifier}
          onChange={(value) => {
            setIdentifier(value);
            setFieldErrors((current) => ({ ...current, 'login-identifier': undefined }));
          }}
          error={fieldErrors['login-identifier']}
          required
        />
        <PasswordField
          id="login-password"
          label="Mật khẩu"
          icon={<LockOutlined />}
          placeholder="Nhập mật khẩu"
          autoComplete="current-password"
          value={password}
          onChange={(value) => {
            setPassword(value);
            setFieldErrors((current) => ({ ...current, 'login-password': undefined }));
          }}
          error={fieldErrors['login-password']}
          labelAside={
            <Link href="/forgot-password" className={styles.labelLink}>
              Quên mật khẩu?
            </Link>
          }
          required
        />
        <button className={styles.submit} type="submit" disabled={loading}>
          {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>
      </form>
      <p className={styles.footer}>
        Chưa có tài khoản? <Link href="/register">Đăng ký ngay</Link>
      </p>
    </AuthShell>
  );
}
