import { Text } from 'react-native';
import { cancellationActor, hasStarted, isMissed } from '../../lib/applications';
import type { ShiftDetail } from '../../lib/types';
import { ActionButton, StatusBadge } from '../Ui';
import { cardStyles as card } from './card-styles';
import { LeaveRequestForm } from './LeaveRequestForm';
import { ReviewForm } from './ReviewForm';

export type PanelHandlers = {
  busy: boolean;
  onAttend: (action: 'check-in' | 'check-out') => void;
  onRequestLeave: (reason: string) => Promise<boolean>;
  onReview: (rating: number, comment: string) => void;
};

function statusText(shift: ShiftDetail): string {
  switch (shift.application_status) {
    case 'PENDING':
      return 'Đơn của bạn đang chờ doanh nghiệp duyệt. Bạn có thể rút đơn trước khi được duyệt.';
    case 'INVITED':
      return 'Doanh nghiệp mời bạn nhận ca này. Hãy nhận hoặc từ chối lời mời.';
    case 'ACCEPTED':
      if (shift.checked_out_at) return 'Đã check-out, đang chờ doanh nghiệp xác nhận.';
      if (shift.checked_in_at) return 'Đã check-in.';
      if (isMissed({ ...shift, status: shift.application_status }))
        return 'Ca đã kết thúc mà bạn chưa check-in.';
      return 'Bạn đã nhận ca. Check-in từ 30 phút trước giờ bắt đầu.';
    case 'LEAVE_REQUESTED':
      return 'Yêu cầu xin nghỉ đã được gửi, đang chờ doanh nghiệp duyệt.';
    case 'COMPLETED':
      return 'Ca đã được doanh nghiệp xác nhận hoàn thành.';
    case 'REJECTED':
      return 'Doanh nghiệp không chọn đơn của bạn cho ca này.';
    case 'DECLINED':
      return 'Bạn đã từ chối lời mời nhận ca này.';
    case 'CANCELLED':
      return 'Ca làm này đã bị huỷ.';
    case 'WITHDRAWN':
      return 'Bạn đã rút đơn ứng tuyển ca này.';
    default:
      return '';
  }
}

function reasonText(shift: ShiftDetail): string | null {
  const reason = shift.cancellation_reason?.trim();
  if (!reason) return null;
  const actor = cancellationActor(shift.cancellation_requested_by);
  if (shift.application_status === 'LEAVE_REQUESTED') return `Lý do xin nghỉ của bạn: ${reason}`;
  return actor ? `Lý do (${actor}): ${reason}` : `Lý do: ${reason}`;
}

/** Status of the student's own application and the actions that belong to it. */
export function ApplicationPanel({
  shift,
  busy,
  onAttend,
  onRequestLeave,
  onReview,
}: { shift: ShiftDetail } & PanelHandlers) {
  const status = shift.application_status;
  if (!status) return null;
  const reason = reasonText(shift);
  const missed = isMissed({ ...shift, status });
  const started = hasStarted(shift);
  return (
    <>
      <Text style={card.section}>Đơn ứng tuyển của bạn</Text>
      <StatusBadge status={status} />
      <Text style={card.line}>{statusText(shift)}</Text>
      {reason ? <Text style={card.error}>{reason}</Text> : null}
      {status === 'ACCEPTED' && !shift.checked_in_at && !missed ? (
        <>
          <ActionButton title="Check-in" onPress={() => onAttend('check-in')} busy={busy} />
          {started ? null : <LeaveRequestForm busy={busy} onSubmit={onRequestLeave} />}
        </>
      ) : null}
      {status === 'ACCEPTED' && shift.checked_in_at && !shift.checked_out_at ? (
        <ActionButton title="Check-out" onPress={() => onAttend('check-out')} busy={busy} />
      ) : null}
      {status === 'COMPLETED' && !shift.reviewed ? <ReviewForm busy={busy} onSubmit={onReview} /> : null}
      {shift.reviewed ? <Text style={card.ok}>Bạn đã đánh giá ca này.</Text> : null}
    </>
  );
}
