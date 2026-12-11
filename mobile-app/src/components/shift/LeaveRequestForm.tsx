import { useState } from 'react';
import { Text, TextInput } from 'react-native';
import { LEAVE_REASON_MAX, LEAVE_REASON_MIN } from '../../lib/application-actions';
import { ActionButton } from '../Ui';
import { cardStyles as card } from './card-styles';

type Props = { busy: boolean; onSubmit: (reason: string) => Promise<boolean> };

/** Collapsed "Xin nghỉ ca" button that opens a reason field. */
export function LeaveRequestForm({ busy, onSubmit }: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');

  if (!open)
    return <ActionButton title="Xin nghỉ ca" secondary onPress={() => setOpen(true)} disabled={busy} />;

  async function submit() {
    const text = reason.trim();
    if (text.length < LEAVE_REASON_MIN) {
      setProblem(`Hãy nhập lý do xin nghỉ (ít nhất ${LEAVE_REASON_MIN} ký tự).`);
      return;
    }
    setProblem('');
    if (await onSubmit(text)) {
      setOpen(false);
      setReason('');
    }
  }

  return (
    <>
      <Text style={card.line}>Lý do xin nghỉ sẽ được gửi tới doanh nghiệp để duyệt.</Text>
      <TextInput
        style={card.input}
        placeholder="Lý do xin nghỉ"
        accessibilityLabel="Lý do xin nghỉ ca"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={LEAVE_REASON_MAX}
        editable={!busy}
      />
      {problem ? <Text style={card.error}>{problem}</Text> : null}
      <ActionButton
        title="Gửi yêu cầu xin nghỉ"
        onPress={() => {
          void submit();
        }}
        busy={busy}
      />
      <ActionButton
        title="Không xin nghỉ nữa"
        secondary
        onPress={() => {
          setOpen(false);
          setProblem('');
        }}
        disabled={busy}
      />
    </>
  );
}
