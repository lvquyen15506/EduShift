import { useCallback, useRef, useState } from 'react';
import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApplicationPanel } from '../../components/shift/ApplicationPanel';
import { cardStyles as card } from '../../components/shift/card-styles';
import { ShiftActions, canApplyTo, hasShiftConflict } from '../../components/shift/ShiftActions';
import { ShiftInfo } from '../../components/shift/ShiftInfo';
import { KeyboardView, LoadingView, Notice } from '../../components/Ui';
import * as actions from '../../lib/application-actions';
import { api, ApiError, errorMessage } from '../../lib/api';
import { useSession } from '../../lib/session';
import type { ShiftDetail } from '../../lib/types';
import { colors } from '../../theme';

export default function JobDetail() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { session, loading: sessionLoading } = useSession();
  const [shift, setShift] = useState<ShiftDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lockRef = useRef(false);

  const load = useCallback(async () => {
    if (!session) return;
    if (!id) {
      setError('Không tìm thấy thông tin ca làm.');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const next = await api<ShiftDetail>('/api/shifts/' + encodeURIComponent(id), {
        token: session.access_token,
      });
      setShift(next);
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [id, session]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (sessionLoading) return <LoadingView />;
  if (!session) return <Redirect href="/login" />;
  if (!id) return <Notice title="Không tải được ca làm" detail="Không tìm thấy thông tin ca làm." />;
  if (loading && (!shift || shift.id !== id)) return <LoadingView />;
  if (!shift || shift.id !== id)
    return (
      <Notice
        title="Không tải được ca làm"
        detail={error}
        onRetry={() => {
          void load();
        }}
      />
    );

  const token = session.access_token;
  const current = shift;
  const applicationId = current.application_id || current.invitation_id || '';

  /** Runs one server action: blocks double taps, reloads the shift, and reports the result. */
  async function run(action: () => Promise<unknown>, success?: { title: string; message: string }) {
    if (lockRef.current) return false;
    lockRef.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      await load();
      if (success) Alert.alert(success.title, success.message);
      return true;
    } catch (cause) {
      // The state changed on the server (shift taken, overlap...): show it, then the reason.
      if (cause instanceof ApiError && cause.status === 409) await load();
      setError(errorMessage(cause));
      return false;
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  const apply = () =>
    run(() => actions.applyToShift(token, current.id), {
      title: 'Ứng tuyển thành công',
      message: 'Doanh nghiệp đã nhận được đơn của bạn.',
    });
  const withdraw = () =>
    run(() => actions.withdrawApplication(token, applicationId), {
      title: 'Đã rút đơn',
      message: 'Bạn có thể ứng tuyển lại nếu ca vẫn còn mở.',
    });
  const respond = (accept: boolean) =>
    run(() => actions.respondToInvitation(token, applicationId, accept), {
      title: accept ? 'Đã nhận ca' : 'Đã từ chối',
      message: accept
        ? 'Ca làm đã xuất hiện trong lịch của bạn.'
        : 'Doanh nghiệp đã nhận được phản hồi của bạn.',
    });
  const attend = (action: 'check-in' | 'check-out') =>
    run(() => actions.attend(token, applicationId, action), {
      title: action === 'check-in' ? 'Đã check-in' : 'Đã check-out',
      message:
        action === 'check-in' ? 'Chúc bạn có ca làm thuận lợi.' : 'Doanh nghiệp sẽ xác nhận chấm công.',
    });
  const leave = (reason: string) =>
    run(() => actions.requestLeave(token, applicationId, reason), {
      title: 'Đã gửi yêu cầu xin nghỉ',
      message: 'Doanh nghiệp sẽ xem xét và phản hồi bạn.',
    });
  const review = (rating: number, comment: string) =>
    run(() => actions.reviewEmployer(token, applicationId, rating, comment), {
      title: 'Cảm ơn bạn',
      message: 'Đánh giá doanh nghiệp đã được lưu.',
    });

  return (
    <KeyboardView>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <ShiftInfo shift={shift} />
        {shift.application_status ? (
          <View style={card.card}>
            <ApplicationPanel
              shift={shift}
              busy={busy}
              onAttend={(action) => void attend(action)}
              onRequestLeave={leave}
              onReview={(rating, comment) => void review(rating, comment)}
            />
          </View>
        ) : null}
        {hasShiftConflict(shift) ? (
          <Text style={styles.warning} accessibilityRole="alert">
            Ca này trùng giờ với ca bạn đã nhận. Doanh nghiệp không thể nhận bạn khi bạn còn giữ ca kia. Nếu
            muốn làm ca này, hãy xin nghỉ ca kia trong “Ca của tôi” và chờ doanh nghiệp duyệt.
          </Text>
        ) : shift.available === false && !shift.shift_conflict && canApplyTo(shift) ? (
          <Text style={styles.warning}>
            Ca này trùng lịch đã khai báo. Bạn vẫn có thể gửi đơn; hãy cân nhắc lịch học, nghỉ ngơi và di
            chuyển.
          </Text>
        ) : null}
        {error ? (
          <Text style={card.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <ShiftActions
          shift={shift}
          busy={busy}
          onApply={() => void apply()}
          onRespond={(accept) => void respond(accept)}
          onWithdraw={() => void withdraw()}
        />
      </ScrollView>
    </KeyboardView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: 18, gap: 14, paddingBottom: 40 },
  warning: {
    color: colors.ink,
    backgroundColor: colors.blush,
    padding: 12,
    borderRadius: 9,
    fontSize: 13,
    lineHeight: 20,
  },
});
