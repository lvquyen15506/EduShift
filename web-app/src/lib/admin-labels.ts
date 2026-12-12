/** Vietnamese names for codes the admin pages would otherwise show raw. */
export const ROLE_LABELS: Record<string, string> = {
  STUDENT: 'Sinh viên',
  EMPLOYER: 'Doanh nghiệp',
  ADMIN: 'Quản trị',
};

export const SHIFT_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  OPEN: { label: 'Đang tuyển', color: 'green' },
  FULL: { label: 'Đủ người', color: 'blue' },
  CLOSED: { label: 'Đã đóng', color: 'default' },
  CANCELLED: { label: 'Đã huỷ', color: 'red' },
};

export const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  APPLICATION: 'Đơn ứng tuyển',
  ATTENDANCE: 'Chấm công',
  FOLLOWED_EMPLOYER: 'Doanh nghiệp đang theo dõi đăng ca',
  INFO: 'Thông tin chung',
  INVITATION: 'Lời mời nhận ca',
  MATCH: 'Ca phù hợp mới',
  VERIFICATION: 'Duyệt doanh nghiệp',
};

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;
export const shiftStatus = (status: string) =>
  SHIFT_STATUS_LABELS[status] ?? { label: status, color: 'default' };
