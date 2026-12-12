'use client';

import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { EyeInvisibleOutlined, EyeOutlined } from '@ant-design/icons';
import styles from './auth-form.module.css';

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'onChange' | 'value'> & {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  icon?: ReactNode;
  hint?: ReactNode;
  error?: string;
  labelAside?: ReactNode;
  trailing?: ReactNode;
};

// One labelled input with an icon, a hint under it and its own error message.
export function AuthField({
  id,
  label,
  value,
  onChange,
  icon,
  hint,
  error,
  labelAside,
  trailing,
  ...input
}: FieldProps) {
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ');
  return (
    <div className={styles.field + (error ? ' ' + styles.fieldInvalid : '')}>
      <div className={styles.labelRow}>
        <label htmlFor={id}>{label}</label>
        {labelAside}
      </div>
      <div className={styles.control}>
        {icon && (
          <span className={styles.controlIcon} aria-hidden="true">
            {icon}
          </span>
        )}
        <input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={
            [icon ? styles.withIcon : '', trailing ? styles.withTrailing : ''].join(' ').trim() || undefined
          }
          {...input}
        />
        {trailing}
      </div>
      {hint && (
        <small id={`${id}-hint`} className={styles.hint}>
          {hint}
        </small>
      )}
      {error && (
        <p id={`${id}-error`} className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

type PasswordProps = Omit<FieldProps, 'type'> & { showRules?: boolean };

// Password input with a show/hide toggle and, for new passwords, a live checklist.
export function PasswordField({ showRules = false, ...props }: PasswordProps) {
  const [visible, setVisible] = useState(false);
  const rules = [
    { ok: props.value.length >= 8, label: 'Ít nhất 8 ký tự' },
    { ok: /[A-Za-z]/.test(props.value), label: 'Có chữ' },
    { ok: /\d/.test(props.value), label: 'Có số' },
  ];
  return (
    <div>
      <AuthField
        {...props}
        type={visible ? 'text' : 'password'}
        trailing={
          <button
            type="button"
            className={styles.reveal}
            onClick={() => setVisible((value) => !value)}
            aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            aria-pressed={visible}
            aria-controls={props.id}
          >
            {visible ? <EyeInvisibleOutlined /> : <EyeOutlined />}
          </button>
        }
      />
      {showRules && (
        <ul className={styles.rules} aria-label="Điều kiện mật khẩu">
          {rules.map((rule) => (
            <li key={rule.label} className={rule.ok ? styles.ruleOk : undefined}>
              <span aria-hidden="true">{rule.ok ? '✓' : '•'}</span> {rule.label}
              <span className={styles.srOnly}>{rule.ok ? ' (đã đạt)' : ' (chưa đạt)'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Focus the first field that has an error after a submit.
export function focusFirstError(errors: Record<string, string | undefined>, order: string[]) {
  const first = order.find((id) => errors[id]);
  if (first) requestAnimationFrame(() => document.getElementById(first)?.focus());
}
