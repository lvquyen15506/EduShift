import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { applicationStatus } from '../lib/applications';
import { colors } from '../theme';

/** Keeps focused inputs above the keyboard. Wrap a ScrollView or FlatList with it. */
export function KeyboardView({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const tone = applicationStatus(status);
  return (
    <View style={[styles.badge, { backgroundColor: tone.background }]}>
      <Text style={[styles.badgeText, { color: tone.color }]}>{tone.label}</Text>
    </View>
  );
}

/** Selectable pill used by filters. */
export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipOn]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function ActionButton({
  title,
  onPress,
  secondary = false,
  disabled = false,
  busy = false,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={[styles.button, secondary && styles.secondary, (disabled || busy) && styles.disabled]}
    >
      {busy ? (
        <ActivityIndicator color={secondary ? colors.magenta : '#fff'} />
      ) : (
        <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function LoadingView() {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.magenta} />
      <Text style={styles.hint}>Đang tải dữ liệu...</Text>
    </View>
  );
}

export function Notice({ title, detail, onRetry }: { title: string; detail?: string; onRetry?: () => void }) {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeTitle}>{title}</Text>
      {detail ? <Text style={styles.hint}>{detail}</Text> : null}
      {onRetry ? <ActionButton title="Thử lại" secondary onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 13,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.magenta, borderColor: colors.magenta },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  chipTextOn: { color: '#fff' },
  button: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.magenta,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary: { backgroundColor: colors.blush },
  disabled: { opacity: 0.55 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  secondaryText: { color: colors.magenta },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: colors.canvas,
  },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  notice: {
    alignItems: 'center',
    gap: 12,
    padding: 24,
    margin: 18,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  noticeTitle: { color: colors.ink, fontSize: 17, fontWeight: '700', textAlign: 'center' },
});
