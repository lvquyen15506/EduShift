import { forwardRef, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Ionicons from '@expo/vector-icons/Ionicons';
import { api } from '../lib/api';
import { colors } from '../theme';

export type InputRef = ComponentRef<typeof TextInput>;

const NIGHT = '#1b0f27';
const ACCENT = '#ff8fb8';
const PLACEHOLDER = '#9b8790';

function useBrandLogo() {
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    api<{ brand_logo_url?: string }>('/api/public/settings')
      .then((settings) => {
        const value = settings.brand_logo_url;
        if (active && value && /^(?:https?:\/\/|data:image\/(?:jpeg|png|webp);base64,)/i.test(value))
          setLogoUrl(value);
      })
      .catch(() => {
        /* Keep the bundled logo when offline. */
      });
    return () => {
      active = false;
    };
  }, []);
  return logoUrl;
}

/** Dark brand band on top (same story as the web auth pages), form on the light canvas below. */
export function AuthScreen({
  kicker,
  title,
  accent,
  eyebrow,
  heading,
  subtitle,
  children,
  footer,
}: {
  kicker: string;
  title: string;
  accent: string;
  eyebrow: string;
  heading: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const logoUrl = useBrandLogo();
  return (
    <View style={styles.fill}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 28 }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.band, { paddingTop: insets.top + 18 }]}>
            <View style={styles.glow} />
            <Image
              source={logoUrl ? { uri: logoUrl } : require('../../assets/icon.png')}
              style={styles.logo}
              accessibilityLabel="Logo EduShift"
            />
            <Text style={styles.kicker}>{kicker}</Text>
            <Text style={styles.bandTitle} accessibilityRole="header">
              {title} <Text style={styles.bandAccent}>{accent}</Text>
            </Text>
          </View>
          <View style={styles.body}>
            <Text style={styles.eyebrow}>{eyebrow}</Text>
            <Text style={styles.heading} accessibilityRole="header">
              {heading}
            </Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            <View style={styles.form}>{children}</View>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

type FieldProps = Omit<TextInputProps, 'style'> & {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  error?: string;
  hint?: string;
  labelAside?: ReactNode;
  trailing?: ReactNode;
};

/** Labelled input with an icon, an optional hint and its own error line. */
export const AuthInput = forwardRef<InputRef, FieldProps>(function AuthInput(
  { label, icon, error, hint, labelAside, trailing, ...input },
  ref,
) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {labelAside}
      </View>
      <View style={[styles.control, focused && styles.controlFocus, error ? styles.controlError : null]}>
        <Ionicons name={icon} size={18} color={error ? colors.red : focused ? colors.magenta : '#a48d97'} />
        <TextInput
          ref={ref}
          style={styles.input}
          placeholderTextColor={PLACEHOLDER}
          accessibilityLabel={label}
          accessibilityHint={error || hint}
          {...input}
          onFocus={(event) => {
            setFocused(true);
            input.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            input.onBlur?.(event);
          }}
        />
        {trailing}
      </View>
      {hint && !error ? <Text style={styles.hint}>{hint}</Text> : null}
      {error ? (
        <Text style={styles.fieldError} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
});

const RULES = [
  { label: 'Ít nhất 8 ký tự', test: (value: string) => value.length >= 8 },
  { label: 'Có chữ', test: (value: string) => /[A-Za-z]/.test(value) },
  { label: 'Có số', test: (value: string) => /\d/.test(value) },
];

/** Password input with a show/hide eye and, for new passwords, the live rule checklist. */
export const PasswordInput = forwardRef<
  InputRef,
  Omit<FieldProps, 'icon' | 'trailing'> & { showRules?: boolean }
>(function PasswordInput({ showRules = false, value = '', ...props }, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <View>
      <AuthInput
        ref={ref}
        icon="lock-closed-outline"
        value={value}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
        trailing={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            hitSlop={12}
            onPress={() => setVisible((current) => !current)}
          >
            <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color="#8a7480" />
          </Pressable>
        }
      />
      {showRules ? (
        <View style={styles.rules} accessibilityLabel="Điều kiện mật khẩu">
          {RULES.map((rule) => {
            const ok = rule.test(value);
            return (
              <View key={rule.label} style={styles.rule}>
                <Ionicons
                  name={ok ? 'checkmark-circle' : 'ellipse-outline'}
                  size={14}
                  color={ok ? colors.green : '#b9a6ae'}
                />
                <Text style={[styles.ruleText, ok && styles.ruleOk]}>{rule.label}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
});

/** Six digit boxes over one hidden input, so paste and SMS/email autofill still work. */
export function OtpBoxes({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const input = useRef<InputRef>(null);
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>Mã xác nhận gồm 6 chữ số</Text>
      <Pressable
        style={styles.otpRow}
        onPress={() => input.current?.focus()}
        accessibilityLabel="Nhập mã xác nhận"
      >
        {Array.from({ length: 6 }, (_, index) => {
          const active = focused && (index === value.length || (index === 5 && value.length === 6));
          return (
            <View
              key={index}
              style={[
                styles.otpBox,
                active && styles.controlFocus,
                error && !value[index] ? styles.controlError : null,
              ]}
            >
              <Text style={styles.otpDigit}>{value[index] ?? ''}</Text>
            </View>
          );
        })}
        <TextInput
          ref={input}
          value={value}
          onChangeText={(next) => onChange(next.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          autoFocus
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.otpHidden}
          caretHidden
        />
      </Pressable>
      {error ? (
        <Text style={styles.fieldError}>{error}</Text>
      ) : (
        <Text style={styles.hint}>Bạn có thể dán cả mã từ email.</Text>
      )}
    </View>
  );
}

/** Seconds left before "Gửi lại mã" can be pressed again. */
export function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return [left, setLeft] as const;
}

export function Banner({ tone, children }: { tone: 'error' | 'notice'; children: ReactNode }) {
  return (
    <View
      style={[styles.banner, tone === 'error' ? styles.bannerError : styles.bannerNotice]}
      accessibilityLiveRegion="polite"
    >
      <Ionicons
        name={tone === 'error' ? 'alert-circle' : 'checkmark-circle'}
        size={18}
        color={tone === 'error' ? colors.red : colors.green}
      />
      <View style={styles.fill}>{children}</View>
    </View>
  );
}

export function TextAction({
  title,
  onPress,
  disabled,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={styles.textAction}
    >
      <Text style={[styles.link, disabled && styles.linkDisabled]}>{title}</Text>
    </Pressable>
  );
}

export const authStyles = StyleSheet.create({
  link: { color: colors.magenta, fontWeight: '700' },
  footerText: { color: colors.muted, textAlign: 'center', fontSize: 14 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bannerText: { color: colors.ink, fontSize: 13, lineHeight: 19 },
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1, backgroundColor: colors.canvas },
  band: {
    backgroundColor: NIGHT,
    paddingHorizontal: 24,
    paddingBottom: 30,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    right: -120,
    top: -90,
    backgroundColor: '#b10e6b',
    opacity: 0.35,
  },
  logo: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)' },
  kicker: { marginTop: 22, color: ACCENT, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  bandTitle: { marginTop: 8, color: '#fff', fontSize: 27, lineHeight: 33, fontWeight: '800' },
  bandAccent: { color: ACCENT },
  body: { paddingHorizontal: 24, paddingTop: 28 },
  eyebrow: { color: colors.magenta, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  heading: { marginTop: 6, color: colors.ink, fontSize: 28, fontWeight: '800' },
  subtitle: { marginTop: 6, color: colors.muted, fontSize: 15, lineHeight: 22 },
  form: { marginTop: 22, gap: 16 },
  footer: { marginTop: 24 },
  field: { gap: 7 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  control: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: '#fff',
  },
  controlFocus: { borderColor: colors.magenta },
  controlError: { borderColor: colors.red, backgroundColor: '#fff7f7' },
  input: { flex: 1, minHeight: 48, color: colors.ink, fontSize: 15 },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  fieldError: { color: colors.red, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  rules: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 8 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  ruleText: { color: colors.muted, fontSize: 12 },
  ruleOk: { color: colors.green, fontWeight: '700' },
  otpRow: { flexDirection: 'row', gap: 8 },
  otpBox: {
    flex: 1,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: '#fff',
  },
  otpDigit: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  otpHidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  banner: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1 },
  bannerError: { backgroundColor: '#fff1f1', borderColor: '#f6c9c9' },
  bannerNotice: { backgroundColor: colors.mint, borderColor: '#bfe9d2' },
  textAction: { paddingVertical: 6 },
  link: { color: colors.magenta, fontWeight: '700', fontSize: 14 },
  linkDisabled: { color: '#c79ab5' },
});
