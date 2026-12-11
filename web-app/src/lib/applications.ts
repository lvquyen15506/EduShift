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
  PENDING: { label: 'Chờ doanh nghiệp duyệt', color: 'orange' },
  INVITED: { label: 'Được mời nhận ca', color: 'purple' },
  ACCEPTED: { label: 'Đã nhận ca', color: 'green' },
  LEAVE_REQUESTED: { label: 'Đang xin nghỉ', color: 'gold' },
  COMPLETED: { label: 'Đã hoàn thành', color: 'blue' },
  REJECTED: { label: 'Không được chọn', color: 'red' },
  DECLINED: { label: 'Đã từ chối lời mời', color: 'default' },
  CANCELLED: { label: 'Đã huỷ', color: 'default' },
  WITHDRAWN: { label: 'Đã rút đơn', color: 'default' },
};

export function applicationStatus(status: string): { label: string; color: string } {
  return APPLICATION_STATUS[status as ApplicationStatus] ?? { label: status, color: 'default' };
}
