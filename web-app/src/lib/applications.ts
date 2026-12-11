import { api } from '@/lib/api';
import { formatDate, formatTime } from '@/lib/vn-time';

/** Shared application (đơn ứng tuyển) types and labels for student and employer screens. */

export type ApplicationStatus =
  | 'PENDING'
  | 'INVITED'
  | 'ACCEPTED'
  | 'LEAVE_REQUESTED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'WITHDRAWN';

/** One row of GET /api/student/applications. Times are ISO 8601 with a UTC offset. */
export type StudentApplication = {
  id: string;
  shift_id: string;
  title: string;
  company_id: string;
  company_name: string;
  location: string;
  hourly_rate: number;
  start_time: string;
  end_time: string;
  shift_status: string;
  status: ApplicationStatus;
  match_score: number;
  applied_at: string;
  checked_in_at: string | null;
  checked_out_at: string | null;
  completed_at: string | null;
  cancellation_reason: string | null;
  cancellation_requested_by: 'STUDENT' | 'EMPLOYER' | null;
  reviewed: boolean;
};

export const APPLICATION_STATUS: Record<ApplicationStatus, { label: string; color: string }> = {
  PENDING: { label: 'Chờ duyệt', color: 'orange' },
  INVITED: { label: 'Được mời nhận ca', color: 'purple' },
  ACCEPTED: { label: 'Đã nhận ca', color: 'green' },
  LEAVE_REQUESTED: { label: 'Đang xin nghỉ', color: 'gold' },
  COMPLETED: { label: 'Đã hoàn thành', color: 'blue' },
  REJECTED: { label: 'Không được chọn', color: 'red' },
  DECLINED: { label: 'Đã từ chối lời mời', color: 'default' },
  CANCELLED: { label: 'Đã huỷ', color: 'default' },
  WITHDRAWN: { label: 'Đã rút đơn', color: 'default' },
};

/** The employer may invite again after a withdrawal, or after cancelling the student or the invitation. */
export function canInviteAgain(item: {
  status: string;
  cancellation_requested_by: 'STUDENT' | 'EMPLOYER' | null;
}): boolean {
  return (
    item.status === 'WITHDRAWN' ||
    (item.status === 'CANCELLED' && item.cancellation_requested_by === 'EMPLOYER')
  );
}

export function applicationStatus(status: string): { label: string; color: string } {
  return APPLICATION_STATUS[status as ApplicationStatus] ?? { label: status, color: 'default' };
}

/* ---- Student-side rules and API calls (shared by the list and the shift detail page) ---- */

/** What the action buttons need to know about one application and its shift. */
export type ApplicationTarget = {
  id: string;
  shift_id: string;
  status: ApplicationStatus;
  start_time: string;
  end_time: string;
  shift_status: string;
  checked_in_at: string | null;
  checked_out_at: string | null;
  reviewed: boolean;
  /** Overlaps a shift the student was already accepted for. Only the shift detail knows this. */
  shift_conflict?: boolean;
};

export type ApplicationTab = 'upcoming' | 'pending' | 'done';

export const APPLICATION_TABS: { key: ApplicationTab; label: string; statuses: ApplicationStatus[] }[] = [
  { key: 'upcoming', label: 'Sắp tới', statuses: ['ACCEPTED', 'LEAVE_REQUESTED'] },
  { key: 'pending', label: 'Đang chờ', statuses: ['PENDING', 'INVITED'] },
  {
    key: 'done',
    label: 'Đã kết thúc',
    statuses: ['COMPLETED', 'REJECTED', 'DECLINED', 'CANCELLED', 'WITHDRAWN'],
  },
];

type Attendable = Pick<StudentApplication, 'status' | 'end_time' | 'checked_in_at'>;

/** The shift ended without a check-in: nothing is upcoming or pending any more. */
export function isMissed(app: Attendable, now: number): boolean {
  const live = ['ACCEPTED', 'LEAVE_REQUESTED', 'PENDING', 'INVITED'].includes(app.status);
  return live && !app.checked_in_at && new Date(app.end_time).getTime() < now;
}

export function applicationTab(app: Attendable, now: number): ApplicationTab {
  if (isMissed(app, now)) return 'done';
  const { status } = app;
  return APPLICATION_TABS.find((tab) => tab.statuses.includes(status))?.key ?? 'done';
}

/** Short sentence explaining what a status means to the student. */
export const APPLICATION_STATUS_NOTE: Record<ApplicationStatus, string> = {
  PENDING: 'Đang chờ doanh nghiệp duyệt đơn của bạn. Bạn có thể rút đơn nếu không còn muốn làm ca này.',
  INVITED: 'Doanh nghiệp mời bạn nhận ca này. Hãy nhận hoặc từ chối lời mời.',
  ACCEPTED: 'Bạn đã được nhận ca này.',
  LEAVE_REQUESTED: 'Bạn đã xin nghỉ ca này, đang chờ doanh nghiệp duyệt.',
  COMPLETED: 'Ca đã được doanh nghiệp xác nhận hoàn thành.',
  REJECTED: 'Doanh nghiệp không chọn đơn của bạn cho ca này.',
  DECLINED: 'Bạn đã từ chối lời mời nhận ca này.',
  CANCELLED: 'Ca này đã bị huỷ.',
  WITHDRAWN: 'Bạn đã rút đơn ứng tuyển ca này.',
};

export const CHECK_IN_LEAD_MINUTES = 30;
export const LEAVE_REASON_MIN = 5;
export const LEAVE_REASON_MAX = 1000;
export const REVIEW_COMMENT_MAX = 1000;

export type ActionState = { enabled: boolean; hint?: string };

/** Mirrors the backend rule: from 30 minutes before the start until the end of the shift. */
export function checkInState(app: ApplicationTarget, now: number): ActionState {
  const start = new Date(app.start_time).getTime();
  const end = new Date(app.end_time).getTime();
  const opens = start - CHECK_IN_LEAD_MINUTES * 60_000;
  if (now < opens) {
    return { enabled: false, hint: `Có thể check-in từ ${formatTime(opens)}${dayNote(opens, now)}` };
  }
  if (now > end) return { enabled: false, hint: 'Ca đã kết thúc mà bạn chưa check-in' };
  return { enabled: true };
}

/** " ngày dd/mm/yyyy" when the moment is not today, so "from 02:00" is never ambiguous. */
function dayNote(moment: number, now: number): string {
  return formatDate(moment) === formatDate(now) ? '' : ` ngày ${formatDate(moment)}`;
}

/** Check-out is only accepted once the shift has ended. */
export function checkOutState(app: ApplicationTarget, now: number): ActionState {
  const end = new Date(app.end_time).getTime();
  if (now < end) {
    return { enabled: false, hint: `Có thể check-out từ ${formatTime(end)}${dayNote(end, now)}` };
  }
  return { enabled: true };
}

export function canApplyAgain(app: ApplicationTarget, now: number): ActionState {
  if (app.shift_status !== 'OPEN') return { enabled: false, hint: 'Ca không còn nhận ứng tuyển' };
  if (new Date(app.start_time).getTime() <= now) return { enabled: false, hint: 'Ca đã bắt đầu' };
  return { enabled: true };
}

const send = (method: string, path: string, body?: unknown) =>
  api<unknown>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const appPath = (id: string, tail: string) => `/api/applications/${encodeURIComponent(id)}/${tail}`;

export const applicationApi = {
  /** Also re-activates a withdrawn application. */
  apply: (shiftId: string) => send('POST', '/api/applications', { shift_id: shiftId }),
  withdraw: (id: string) => send('POST', appPath(id, 'withdraw')),
  respond: (id: string, accept: boolean) => send('PATCH', appPath(id, 'respond'), { accept }),
  checkIn: (id: string) => send('PATCH', appPath(id, 'check-in')),
  checkOut: (id: string) => send('PATCH', appPath(id, 'check-out')),
  requestLeave: (id: string, reason: string) => send('POST', appPath(id, 'leave-request'), { reason }),
  review: (id: string, rating: number, comment: string) =>
    send('POST', appPath(id, 'reviews'), { rating, comment }),
};
