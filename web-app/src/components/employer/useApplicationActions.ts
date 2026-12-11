'use client';

import { useRef, useState } from 'react';
import type { MessageInstance } from 'antd/es/message/interface';
import { api } from '@/lib/api';
import { bulkHiringApi, type BulkDecision, type BulkResponse } from '@/lib/bulk-hiring';
import type { BulkRun } from './BulkActions';

const base = (id: string) => '/api/applications/' + encodeURIComponent(id);
const patch = (id: string, action: string, body?: unknown) =>
  api(base(id) + '/' + action, { method: 'PATCH', ...(body ? { body: JSON.stringify(body) } : {}) });
const post = (id: string, action: string, body: unknown) =>
  api(base(id) + '/' + action, { method: 'POST', body: JSON.stringify(body) });

export type ApplicationActions = {
  /** Application (or student, when inviting) being handled, or "bulk"; null when idle. */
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
  invite: (studentId: string) => Promise<void>;
  /** Throws when the whole request fails; failures of single items are in the response. */
  decideMany: (decision: BulkDecision, ids: string[]) => Promise<BulkRun>;
  /** Same contract as `decideMany`. */
  inviteMany: (studentIds: string[]) => Promise<BulkRun>;
};

/** Employer actions on the applications of one shift. Each one runs alone, then reloads the list. */
export function useApplicationActions(
  shiftId: string,
  reload: () => Promise<void>,
  messageApi: MessageInstance,
): ApplicationActions {
  const [busyId, setBusyId] = useState<string | null>(null);
  // State only changes on the next render; the ref also stops a second click before that.
  const locked = useRef(false);

  async function exclusive<T>(id: string, job: () => Promise<T>): Promise<T> {
    if (locked.current) throw new Error('Đang xử lý thao tác khác, vui lòng đợi.');
    locked.current = true;
    setBusyId(id);
    try {
      return await job();
    } finally {
      locked.current = false;
      setBusyId(null);
    }
  }

  function runThrowing(id: string, request: () => Promise<unknown>, success: string) {
    return exclusive(id, async () => {
      await request();
      await reload();
      messageApi.success(success);
    });
  }

  async function run(id: string, request: () => Promise<unknown>, success: string, fallback: string) {
    if (locked.current) return;
    try {
      await runThrowing(id, request, success);
    } catch (cause) {
      messageApi.error(cause instanceof Error ? cause.message : fallback);
    }
  }

  async function tryReload(): Promise<boolean> {
    try {
      await reload();
      return true;
    } catch {
      return false;
    }
  }

  /** Reloads after a failure too: the usual cause is that the shift changed in the meantime. */
  function runBulk(request: () => Promise<BulkResponse>): Promise<BulkRun> {
    return exclusive('bulk', async () => {
      let response: BulkResponse;
      try {
        response = await request();
      } catch (cause) {
        await tryReload();
        throw cause;
      }
      return { response, stale: !(await tryReload()) };
    });
  }

  return {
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
    invite: (studentId) =>
      run(
        studentId,
        () =>
          api('/api/shifts/' + encodeURIComponent(shiftId) + '/invitations', {
            method: 'POST',
            body: JSON.stringify({ student_id: studentId }),
          }),
        'Đã gửi lời mời cho sinh viên',
        'Không thể gửi lời mời',
      ),
    decideMany: (decision, ids) => runBulk(() => bulkHiringApi.decide(shiftId, decision, ids)),
    inviteMany: (studentIds) => runBulk(() => bulkHiringApi.invite(shiftId, studentIds)),
  };
}
