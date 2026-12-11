/** Application (đơn ứng tuyển) types and labels. Mirrors web-app/src/lib/applications.ts. */
import { colors } from '../theme';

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

type Tone = { label: string; color: string; background: string };

const NEUTRAL = { color: colors.muted, background: '#f3eef0' };
const TONES: Record<ApplicationStatus, Tone> = {
  PENDING: { label: 'Chờ duyệt', color: '#9a5b00', background: '#fff1d6' },
  INVITED: { label: 'Được mời nhận ca', color: '#6b2fa0', background: '#f1e6fb' },
  ACCEPTED: { label: 'Đã nhận ca', color: colors.green, background: colors.mint },
  LEAVE_REQUESTED: { label: 'Đang xin nghỉ', color: '#8a6d00', background: '#fff6cc' },
  COMPLETED: { label: 'Đã hoàn thành', color: '#1450a3', background: '#e3eefd' },
  REJECTED: { label: 'Không được chọn', color: colors.red, background: '#fde8e8' },
  DECLINED: { label: 'Đã từ chối lời mời', ...NEUTRAL },
  CANCELLED: { label: 'Đã huỷ', ...NEUTRAL },
  WITHDRAWN: { label: 'Đã rút đơn', ...NEUTRAL },
};

export function applicationStatus(status: string): Tone {
  return TONES[status as ApplicationStatus] ?? { label: status, ...NEUTRAL };
}

export type ApplicationGroup = 'upcoming' | 'waiting' | 'closed';

export const GROUP_TITLES: Record<ApplicationGroup, string> = {
  upcoming: 'Sắp tới',
  waiting: 'Đang chờ',
  closed: 'Đã kết thúc',
};

type Attendable = { status?: string | null; end_time: string; checked_in_at?: string | null };

/** The shift ended without a check-in: nothing is upcoming or waiting any more. */
export function isMissed(app: Attendable): boolean {
  const live = ['ACCEPTED', 'LEAVE_REQUESTED', 'PENDING', 'INVITED'].includes(app.status || '');
  return live && !app.checked_in_at && new Date(app.end_time).getTime() < Date.now();
}

export function hasStarted(shift: { start_time: string }): boolean {
  return new Date(shift.start_time).getTime() <= Date.now();
}

export function applicationGroup(app: Attendable): ApplicationGroup {
  if (isMissed(app)) return 'closed';
  const { status } = app;
  if (status === 'ACCEPTED' || status === 'LEAVE_REQUESTED') return 'upcoming';
  if (status === 'PENDING' || status === 'INVITED') return 'waiting';
  return 'closed';
}

/** Who cancelled, for the cancellation notice. */
export function cancellationActor(by: 'STUDENT' | 'EMPLOYER' | null | undefined): string {
  if (by === 'EMPLOYER') return 'Doanh nghiệp';
  if (by === 'STUDENT') return 'Bạn';
  return '';
}
