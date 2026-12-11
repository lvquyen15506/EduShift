import { api } from '@/lib/api';

/** Limits of the bulk endpoints (docs/API.md, "Tuyển hàng loạt"). */
export const MAX_DECISIONS = 100;
export const MAX_INVITATIONS = 20;

/** What both candidate lists need to know about the chosen shift (a row of GET /api/shifts). */
export type HiringShift = {
  id: string;
  title: string;
  start_time: string;
  status: string;
  required_workers: number;
};

export type BulkDecision = 'ACCEPT' | 'REJECT';
export type BulkItemResult = { id: string; ok: boolean; status: string | null; error: string | null };
export type BulkResponse = { succeeded: number; results: BulkItemResult[] };

const shiftUrl = (shiftId: string, tail: string) => `/api/shifts/${encodeURIComponent(shiftId)}/${tail}`;

export const bulkHiringApi = {
  /** Seats are given in the order of `ids`. */
  decide: (shiftId: string, action: BulkDecision, ids: string[]) =>
    api<BulkResponse>(shiftUrl(shiftId, 'applications/decide'), {
      method: 'POST',
      body: JSON.stringify({ action, application_ids: ids }),
    }),
  invite: (shiftId: string, studentIds: string[]) =>
    api<BulkResponse>(shiftUrl(shiftId, 'invitations/bulk'), {
      method: 'POST',
      body: JSON.stringify({ student_ids: studentIds }),
    }),
};

/** Why a shift cannot take more people, or null while it still can. Mirrors the backend rule. */
export function closedReason(status: string, startMs: number, nowMs: number): string | null {
  if (startMs <= nowMs) return 'Ca đã bắt đầu';
  if (status === 'OPEN') return null;
  if (status === 'FULL') return 'Ca đã đủ người';
  if (status === 'DRAFT') return 'Ca chưa được đăng';
  return 'Ca đã đóng tuyển';
}

/** A student asking for leave keeps the seat until the employer agrees. */
export function seatsLeft(requiredWorkers: number, applications: { status: string }[]): number {
  const taken = applications.filter((item) => ['ACCEPTED', 'LEAVE_REQUESTED'].includes(item.status)).length;
  return Math.max(0, requiredWorkers - taken);
}
