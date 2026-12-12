'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { IdcardOutlined, LockOutlined, MailOutlined, ShopOutlined, UserOutlined } from '@ant-design/icons';
import OtpCodeInput from '@/components/OtpCodeInput';
import AuthShell from '@/components/auth/AuthShell';
import { AuthField, PasswordField, focusFirstError } from '@/components/auth/AuthFields';
import { API_URL, setSession } from '@/lib/auth';
import { isValidTaxCode, TAX_CODE_RULE_MESSAGE } from '@/lib/tax-code';
import { isValidNewPassword, PASSWORD_RULE_MESSAGE } from '@/lib/password';

const RESEND_SECONDS = 60;
const FIELD_ORDER = [
  'register-name',
  'register-identifier',
  'register-tax-code',
  'register-email',
  'register-password',
  'register-consent',
];
import styles from '@/components/auth/auth-form.module.css';

export type Role = 'STUDENT' | 'EMPLOYER';

export default function RegisterForm({ initialRole }: { initialRole: Role }) {
  const [role, setRole] = useState<Role>(initialRole);
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [taxCode, setTaxCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<'details' | 'verify' | 'success'>('details');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [resendIn, setResendIn] = useState(0);
  const isStudent = role === 'STUDENT';

  // Countdown before "Gửi lại mã" can be used again; the server keeps its own limit.
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  const clearFieldError = (id: string) => setFieldErrors((current) => ({ ...current, [id]: undefined }));

  const validateDetails = () => {
    const trimmedEmail = email.trim();
    const errors: Record<string, string | undefined> = {
      'register-name': name.trim()
        ? undefined
        : isStudent
          ? 'Vui lòng nhập họ và tên'
          : 'Vui lòng nhập tên doanh nghiệp',
      'register-identifier': isStudent && !identifier.trim() ? 'Vui lòng nhập MSSV' : undefined,
      'register-tax-code': !isStudent
        ? !taxCode.trim()
          ? 'Vui lòng nhập mã số thuế'
          : !isValidTaxCode(taxCode)
            ? TAX_CODE_RULE_MESSAGE
            : undefined
        : undefined,
      'register-email': !trimmedEmail
        ? 'Vui lòng nhập email'
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
          ? 'Email chưa đúng định dạng, ví dụ ban@example.com'
          : undefined,
      'register-password': !password
        ? 'Vui lòng nhập mật khẩu'
        : !isValidNewPassword(password)
          ? PASSWORD_RULE_MESSAGE
          : undefined,
      'register-consent': consent ? undefined : 'Bạn cần đồng ý với điều khoản để tạo tài khoản',
    };
    setFieldErrors(errors);
    focusFirstError(errors, FIELD_ORDER);
    return !Object.values(errors).some(Boolean);
  };

  const changeRole = (nextRole: Role) => {
    setRole(nextRole);
    setIdentifier('');
    setTaxCode('');
    setName('');
    setEmail('');
    setPassword('');
    setConsent(false);
    setStage('details');
    setCode('');
    setError('');
    setNotice('');
    setFieldErrors({});
  };

  const post = async (path: string, body: unknown) => {
    const res = await fetch(API_URL + path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(typeof data.detail === 'string' ? data.detail : 'Không thể thực hiện yêu cầu');
    return data;
  };

  const requestCode = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setError('');
    setNotice('');
    if (!validateDetails()) return;
    setLoading(true);
    try {
      await post('/api/auth/register', {
        role,
        password,
        username: isStudent ? identifier.trim() : null,
        email: email.trim().toLowerCase(),
        full_name: isStudent ? name.trim() : null,
        company_name: isStudent ? null : name.trim(),
        tax_code: isStudent ? null : taxCode.trim(),
      });
      setStage('verify');
      setCode('');
      setNotice('Mã OTP đã được gửi đến email. Mã có hiệu lực trong 10 phút.');
      setResendIn(RESEND_SECONDS);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi');
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (code.trim().length !== 6) {
      setError('Vui lòng nhập đủ 6 chữ số của mã xác nhận');
      document.getElementById('register-code')?.focus();
      return;
    }
    setLoading(true);
    try {
      const data = await post('/api/auth/register/verify', {
        email: email.trim().toLowerCase(),
        code: code.trim(),
        client: 'web',
      });
      if (data && typeof data.access_token === 'string' && data.access_token) {
        setSession(data);
      }
      setStage('success');
      setNotice('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Mã OTP không hợp lệ');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell variant={isStudent ? 'student' : 'employer'}>
      <header className={styles.header}>
        <span className={styles.eyebrow}>THAM GIA EDUSHIFT</span>
        <h1 id="register-title">
          {stage === 'details'
            ? 'Tạo tài khoản'
            : stage === 'verify'
              ? 'Xác nhận email'
              : 'Tài khoản đã sẵn sàng'}
        </h1>
        <p>
          {stage === 'details'
            ? isStudent
              ? 'Bắt đầu tìm ca làm phù hợp với lịch học của bạn.'
              : 'Đăng ca và tìm sinh viên rảnh đúng giờ bạn cần.'
            : stage === 'verify'
              ? 'Nhập mã 6 số đã gửi tới ' + email + '.'
              : 'Email của bạn đã được xác nhận thành công.'}
        </p>
      </header>

      {stage === 'details' && (
        <div className={styles.roleSwitch} role="group" aria-label="Loại tài khoản">
          <button
            type="button"
            className={styles.roleButton + (isStudent ? ' ' + styles.roleActive : '')}
            aria-pressed={isStudent}
            onClick={() => changeRole('STUDENT')}
          >
            Sinh viên
          </button>
          <button
            type="button"
            className={styles.roleButton + (!isStudent ? ' ' + styles.roleActive : '')}
            aria-pressed={!isStudent}
            onClick={() => changeRole('EMPLOYER')}
          >
            Doanh nghiệp
          </button>
        </div>
      )}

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

      {stage === 'success' ? (
        <div className={styles.successPanel} role="status">
          <span className={styles.successIcon} aria-hidden="true">
            ✓
          </span>
          <h2>Đăng ký thành công</h2>
          <p>
            {isStudent
              ? 'Bạn có thể đăng nhập và bắt đầu tìm ca làm phù hợp với lịch học.'
              : 'Bạn có thể đăng nhập. Tài khoản doanh nghiệp cần được quản trị viên duyệt trước khi đăng ca.'}
          </p>
          <Link className={styles.successLink} href="/login">
            Đi đến đăng nhập
          </Link>
        </div>
      ) : (
        <form className={styles.form} onSubmit={stage === 'details' ? requestCode : verifyCode} noValidate>
          {stage === 'details' ? (
            <>
              <AuthField
                id="register-name"
                label={isStudent ? 'Họ và tên' : 'Tên doanh nghiệp'}
                icon={isStudent ? <UserOutlined /> : <ShopOutlined />}
                autoComplete={isStudent ? 'name' : 'organization'}
                placeholder={isStudent ? 'Nguyễn Văn A' : 'Công ty TNHH EduShift'}
                value={name}
                onChange={(value) => {
                  setName(value);
                  clearFieldError('register-name');
                }}
                error={fieldErrors['register-name']}
                required
              />
              {isStudent ? (
                <AuthField
                  id="register-identifier"
                  label="MSSV (tên đăng nhập)"
                  icon={<IdcardOutlined />}
                  autoComplete="username"
                  placeholder="Ví dụ: 261800009"
                  value={identifier}
                  onChange={(value) => {
                    setIdentifier(value);
                    clearFieldError('register-identifier');
                  }}
                  error={fieldErrors['register-identifier']}
                  required
                />
              ) : (
                <AuthField
                  id="register-tax-code"
                  label="Mã số thuế"
                  icon={<IdcardOutlined />}
                  inputMode="numeric"
                  maxLength={20}
                  placeholder="10 số, hoặc 12 số với hộ kinh doanh"
                  value={taxCode}
                  onChange={(value) => {
                    setTaxCode(value);
                    clearFieldError('register-tax-code');
                  }}
                  hint="Chỉ quản trị viên EduShift xem được, để xác minh trước khi duyệt đăng ca."
                  error={fieldErrors['register-tax-code']}
                  required
                />
              )}
              <AuthField
                id="register-email"
                label="Email"
                type="email"
                icon={<MailOutlined />}
                autoComplete="email"
                placeholder="ban@example.com"
                value={email}
                onChange={(value) => {
                  setEmail(value);
                  clearFieldError('register-email');
                }}
                hint="Mã xác nhận sẽ được gửi tới email này."
                error={fieldErrors['register-email']}
                required
              />
              <PasswordField
                id="register-password"
                label="Mật khẩu"
                icon={<LockOutlined />}
                autoComplete="new-password"
                placeholder="Tạo mật khẩu"
                value={password}
                onChange={(value) => {
                  setPassword(value);
                  clearFieldError('register-password');
                }}
                error={fieldErrors['register-password']}
                showRules
                required
              />
              <label className={styles.consent} htmlFor="register-consent">
                <input
                  id="register-consent"
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => {
                    setConsent(event.target.checked);
                    clearFieldError('register-consent');
                  }}
                  aria-invalid={fieldErrors['register-consent'] ? true : undefined}
                  aria-describedby={fieldErrors['register-consent'] ? 'register-consent-error' : undefined}
                  required
                />
                <span>
                  Tôi đã đọc và đồng ý với <Link href="/terms">Điều khoản sử dụng</Link> và{' '}
                  <Link href="/privacy">Chính sách quyền riêng tư</Link>, bao gồm việc EduShift xử lý dữ liệu
                  cá nhân của tôi theo Luật Bảo vệ dữ liệu cá nhân 2025.
                </span>
              </label>
              {fieldErrors['register-consent'] && (
                <p
                  id="register-consent-error"
                  className={styles.fieldError + ' ' + styles.consentError}
                  role="alert"
                >
                  {fieldErrors['register-consent']}
                </p>
              )}
            </>
          ) : (
            <OtpCodeInput id="register-code" value={code} onChange={setCode} disabled={loading} />
          )}
          <button className={styles.submit} type="submit" disabled={loading}>
            {loading
              ? 'Đang xử lý...'
              : stage === 'details'
                ? 'Gửi mã xác nhận'
                : 'Xác nhận và tạo tài khoản'}
          </button>
          {stage === 'verify' && (
            <div className={styles.otpActions}>
              <button
                type="button"
                className={styles.textButton}
                disabled={loading}
                onClick={() => {
                  setStage('details');
                  setCode('');
                  setError('');
                  setNotice('');
                }}
              >
                Sửa thông tin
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

      {stage !== 'success' && (
        <p className={styles.footer}>
          Đã có tài khoản? <Link href="/login">Đăng nhập</Link>
        </p>
      )}
    </AuthShell>
  );
}
