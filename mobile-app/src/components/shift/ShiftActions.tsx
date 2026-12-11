import { Alert } from 'react-native';
import { hasStarted } from '../../lib/applications';
import type { ShiftDetail } from '../../lib/types';
import { ActionButton } from '../Ui';

type Props = {
  shift: ShiftDetail;
  busy: boolean;
  onApply: () => void;
  onRespond: (accept: boolean) => void;
  onWithdraw: () => void;
};

/** Can the student send (or re-send) an application for this shift right now? */
export function canApplyTo(shift: ShiftDetail): boolean {
  const status = shift.application_status;
  return shift.status === 'OPEN' && !shift.invitation_id && (!status || status === 'WITHDRAWN');
}

/** Overlaps a shift the student already holds, and that still matters for this application. */
export function hasShiftConflict(shift: ShiftDetail): boolean {
  const open = Boolean(shift.invitation_id) || shift.application_status === 'PENDING' || canApplyTo(shift);
  return Boolean(shift.shift_conflict) && open && !hasStarted(shift);
}

export function confirmWithdraw(onConfirm: () => void) {
  Alert.alert('Rút đơn ứng tuyển?', 'Doanh nghiệp sẽ được báo là bạn không còn muốn làm ca này.', [
    { text: 'Giữ đơn', style: 'cancel' },
    { text: 'Rút đơn', style: 'destructive', onPress: onConfirm },
  ]);
}

/** Primary buttons at the bottom of the shift detail, chosen by application status. */
export function ShiftActions({ shift, busy, onApply, onRespond, onWithdraw }: Props) {
  if (shift.invitation_id) {
    return (
      <>
        <ActionButton
          title="Nhận lời mời"
          onPress={() => onRespond(true)}
          busy={busy}
          disabled={shift.shift_conflict}
        />
        <ActionButton title="Từ chối lời mời" secondary onPress={() => onRespond(false)} disabled={busy} />
      </>
    );
  }
  if (shift.application_status === 'PENDING') {
    return <ActionButton title="Rút đơn" secondary onPress={() => confirmWithdraw(onWithdraw)} busy={busy} />;
  }
  if (canApplyTo(shift)) {
    const again = shift.application_status === 'WITHDRAWN';
    return (
      <ActionButton
        title={again ? 'Ứng tuyển lại' : 'Ứng tuyển ngay'}
        onPress={onApply}
        busy={busy}
        disabled={shift.shift_conflict}
      />
    );
  }
  if (shift.application_status) return null;
  return <ActionButton title="Ca này chưa thể ứng tuyển" onPress={onApply} disabled />;
}
