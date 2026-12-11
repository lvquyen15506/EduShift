import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError, errorMessage } from '../lib/api';
import { isValidNewPassword, PASSWORD_RULE_MESSAGE } from '../lib/password';
import { useSession } from '../lib/session';
import { colors } from '../theme';
import { ActionButton } from './Ui';

/** Change-password form for the profile tab. A wrong current password never signs the user out. */
export function ChangePasswordCard() {
  const { changePassword } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const lockRef = useRef(false);

  async function submit() {
    if (lockRef.current) return;
    setSuccess('');
    if (!current) return setError('Nhập mật khẩu hiện tại.');
    if (!isValidNewPassword(next)) return setError(PASSWORD_RULE_MESSAGE + '.');
    if (next === current) return setError('Mật khẩu mới phải khác mật khẩu hiện tại.');
    if (next !== confirm) return setError('Mật khẩu nhập lại không khớp.');
    lockRef.current = true;
    setBusy(true);
    setError('');
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setSuccess('Đã đổi mật khẩu. Các thiết bị khác sẽ phải đăng nhập lại.');
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 403
          ? 'Mật khẩu hiện tại không đúng.'
          : errorMessage(cause),
      );
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Đổi mật khẩu</Text>
      <TextInput
        style={styles.input}
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        placeholder="Mật khẩu hiện tại"
        accessibilityLabel="Mật khẩu hiện tại"
        editable={!busy}
      />
      <TextInput
        style={styles.input}
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        placeholder="Mật khẩu mới"
        accessibilityLabel="Mật khẩu mới"
        editable={!busy}
      />
      <TextInput
        style={styles.input}
        value={confirm}
        onChangeText={setConfirm}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        placeholder="Nhập lại mật khẩu mới"
        accessibilityLabel="Nhập lại mật khẩu mới"
        editable={!busy}
      />
      <Text style={styles.hint}>{PASSWORD_RULE_MESSAGE}.</Text>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {success ? (
        <Text style={styles.success} accessibilityLiveRegion="polite">
          {success}
        </Text>
      ) : null}
      <ActionButton
        title="Đổi mật khẩu"
        onPress={() => {
          void submit();
        }}
        busy={busy}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 18,
    gap: 13,
    backgroundColor: '#fff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  title: { color: colors.ink, fontWeight: '700', fontSize: 14 },
  input: {
    minHeight: 45,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 9,
    paddingHorizontal: 12,
    color: colors.ink,
  },
  hint: { color: colors.muted, fontSize: 12 },
  error: { color: colors.red, fontSize: 13 },
  success: { color: colors.green, fontSize: 13 },
});
