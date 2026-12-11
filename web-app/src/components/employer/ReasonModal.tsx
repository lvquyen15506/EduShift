'use client';

import { useState } from 'react';
import { Alert, Input, Modal } from 'antd';

type Props = {
  open: boolean;
  title: string;
  description: string;
  okText: string;
  /** Minimum trimmed length; 0 makes the reason optional. */
  minLength: number;
  danger?: boolean;
  onCancel: () => void;
  /** Throw an Error to keep the modal open and show its message. */
  onSubmit: (reason: string) => Promise<void>;
};

export default function ReasonModal({
  open,
  title,
  description,
  okText,
  minLength,
  danger,
  onCancel,
  onSubmit,
}: Props) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const trimmed = reason.trim();
  const tooShort = trimmed.length < minLength;

  async function submit() {
    if (submitting || tooShort) return;
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(trimmed);
      setReason('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể thực hiện thao tác.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={title}
      open={open}
      okText={okText}
      cancelText="Đóng"
      okButtonProps={{ danger, disabled: tooShort, loading: submitting }}
      cancelButtonProps={{ disabled: submitting }}
      onCancel={() => {
        setError('');
        onCancel();
      }}
      onOk={() => void submit()}
      destroyOnHidden
    >
      <p>{description}</p>
      <Input.TextArea
        aria-label={minLength ? 'Lý do (bắt buộc)' : 'Lý do (không bắt buộc)'}
        placeholder={minLength ? `Lý do (ít nhất ${minLength} ký tự)` : 'Lý do (không bắt buộc)'}
        value={reason}
        maxLength={1000}
        rows={3}
        showCount
        onChange={(event) => setReason(event.target.value)}
      />
      {error && <Alert style={{ marginTop: 12 }} type="error" showIcon title={error} />}
    </Modal>
  );
}
