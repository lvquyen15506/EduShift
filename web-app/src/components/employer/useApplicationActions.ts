'use client';

import { useState } from 'react';
import { message } from 'antd';
import { api } from '@/lib/api';

const base = (id: string) => '/api/applications/' + encodeURIComponent(id);
const patch = (id: string, action: string, body?: unknown) =>
  api(base(id) + '/' + action, { method: 'PATCH', ...(body ? { body: JSON.stringify(body) } : {}) });
const post = (id: string, action: string, body: unknown) =>
  api(base(id) + '/' + action, { method: 'POST', body: JSON.stringify(body) });

export type ApplicationActions = {
  busyId: string | null;
  accept: (id: string) => Promise<void>;
  reject: (id: string) => Promise<void>;
  complete: (id: string) => Promise<void>;
  review: (id: string, rating: number) => Promise<void>;
  approveLeave: (id: string) => Promise<void>;
  /** Throws on failure so a modal can show the message. */
  refuseLeave: (id: string, reason: string) => Promise<void>;
  /** Throws on failure so a modal can show the message. */
  cancel: (id: string, reason: string) => Promise<void>;
};

/** Employer actions on applications. Each one runs alone, then reloads the list. */
export function useApplicationActions(reload: () => Promise<void>) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [messageApi, contextHolder] = message.useMessage();

  async function run(id: string, request: () => Promise<unknown>, success: string, fallback: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      await request();
      await reload();
      messageApi.success(success);
    } catch (cause) {
      messageApi.error(cause instanceof Error ? cause.message : fallback);
    } finally {
      setBusyId(null);
    }
  }

  async function runThrowing(id: string, request: () => Promise<unknown>, success: string) {
    if (busyId) throw new Error('Đang xử lý thao tác khác, vui lòng đợi.');
    setBusyId(id);
    try {
      await request();
      await reload();
      messageApi.success(success);
    } finally {
      setBusyId(null);
    }
  }

  const actions: ApplicationActions = {
    busyId,
    accept: (id) =>
      run(
        id,
        () => patch(id, 'accept'),
        'Đã nhận ứng viên và xếp ca vào lịch của sinh viên',
        'Không thể nhận ứng viên',
      ),
    reject: (id) => run(id, () => patch(id, 'reject'), 'Đã từ chối đơn ứng tuyển', 'Không thể từ chối đơn'),
    complete: (id) =>
      run(id, () => patch(id, 'complete'), 'Đã xác nhận hoàn thành ca', 'Không thể xác nhận chấm công'),
    review: (id, rating) =>
      run(id, () => post(id, 'reviews', { rating }), 'Đã đánh giá sinh viên', 'Không thể gửi đánh giá'),
    approveLeave: (id) =>
      run(
        id,
        () => patch(id, 'leave-request', { approve: true }),
        'Đã duyệt nghỉ, sinh viên được báo',
        'Không thể duyệt yêu cầu nghỉ',
      ),
    refuseLeave: (id, reason) =>
      runThrowing(
        id,
        () => patch(id, 'leave-request', { approve: false, ...(reason ? { reason } : {}) }),
        'Đã từ chối yêu cầu nghỉ, sinh viên vẫn giữ ca',
      ),
    cancel: (id, reason) => runThrowing(id, () => post(id, 'cancel', { reason }), 'Đã huỷ ca của sinh viên'),
  };
  return { actions, contextHolder };
}
