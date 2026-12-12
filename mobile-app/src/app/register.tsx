import { useRef, useState } from 'react';
import { Link, Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AuthInput,
  type InputRef,
  AuthScreen,
  authStyles,
  Banner,
  OtpBoxes,
  PasswordInput,
  TextAction,
  useCountdown,
} from '../components/AuthKit';
import { ActionButton, LoadingView } from '../components/Ui';
import { errorMessage } from '../lib/api';
import { openPage, PRIVACY_URL, TERMS_URL } from '../lib/legal';
import { isValidNewPassword, PASSWORD_RULE_MESSAGE } from '../lib/password';
import { useSession } from '../lib/session';
import { colors } from '../theme';

type Field = 'fullName' | 'username' | 'email' | 'password' | 'agreed';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Register() {
  const { session, loading, signUp, verifySignUp } = useSession();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [stage, setStage] = useState<'details' | 'verify'>('details');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [codeError, setCodeError] = useState('');
  const [resendIn, setResendIn] = useCountdown();
  const fullNameRef = useRef<InputRef>(null);
  const usernameRef = useRef<InputRef>(null);
  const emailRef = useRef<InputRef>(null);
  const passwordRef = useRef<InputRef>(null);
  if (loading) return <LoadingView />;
  if (session) return <Redirect href="/(tabs)/jobs" />;

  const clear = (field: Field) => {
    if (errors[field]) setErrors({ ...errors, [field]: undefined });
  };

  async function submit() {
    const next: Partial<Record<Field, string>> = {};
    if (!fullName.trim()) next.fullName = 'Vui lòng nhập họ và tên';
    if (!username.trim()) next.username = 'Vui lòng nhập MSSV';
    if (!email.trim()) next.email = 'Vui lòng nhập email';
    else if (!EMAIL_PATTERN.test(email.trim()))
      next.email = 'Email chưa đúng định dạng, ví dụ ban@example.com';
    if (!password) next.password = 'Vui lòng nhập mật khẩu';
    else if (!isValidNewPassword(password)) next.password = PASSWORD_RULE_MESSAGE;
    if (!agreed) next.agreed = 'Bạn cần đồng ý với điều khoản để tạo tài khoản';
    setErrors(next);
    setError('');
    const first = (
      [
        [next.fullName, fullNameRef],
        [next.username, usernameRef],
        [next.email, emailRef],
        [next.password, passwordRef],
      ] as const
    ).find(([message]) => message);
    if (first) return first[1].current?.focus();
    if (next.agreed) return;
    setBusy(true);
    try {
      await signUp(fullName.trim(), username.trim(), email.trim().toLowerCase(), password);
      setStage('verify');
      setCode('');
      setResendIn(60);
      setNotice('Mã OTP đã gửi đến email. Mã có hiệu lực trong 10 phút.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!/^\d{6}$/.test(code)) {
      setCodeError('Vui lòng nhập đủ 6 chữ số của mã xác nhận');
      return;
    }
    setCodeError('');
    setBusy(true);
    setError('');
    try {
      await verifySignUp(email.trim().toLowerCase(), code, username.trim());
      router.replace('/(tabs)/jobs');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      kicker="DÀNH CHO SINH VIÊN"
      title="Đi làm thêm"
      accent="vừa khít lịch học."
      eyebrow="THAM GIA EDUSHIFT"
      heading={stage === 'details' ? 'Tạo tài khoản' : 'Xác nhận email'}
      subtitle={
        stage === 'details'
          ? 'Bắt đầu tìm ca làm phù hợp với lịch học của bạn.'
          : `Nhập mã 6 số đã gửi tới ${email.trim()}.`
      }
      footer={
        <Text style={authStyles.footerText}>
          Đã có tài khoản?{' '}
          <Link href="/login" style={authStyles.link}>
            Đăng nhập
          </Link>
        </Text>
      }
    >
      {notice && stage === 'verify' ? (
        <Banner tone="notice">
          <Text style={authStyles.bannerText}>{notice}</Text>
        </Banner>
      ) : null}
      {error ? (
        <Banner tone="error">
          <Text style={authStyles.bannerText}>{error}</Text>
        </Banner>
      ) : null}
      {stage === 'details' ? (
        <>
          <AuthInput
            ref={fullNameRef}
            label="Họ và tên"
            icon="person-outline"
            value={fullName}
            onChangeText={(value) => {
              setFullName(value);
              clear('fullName');
            }}
            autoComplete="name"
            returnKeyType="next"
            onSubmitEditing={() => usernameRef.current?.focus()}
            placeholder="Nguyễn Văn A"
            error={errors.fullName}
          />
          <AuthInput
            ref={usernameRef}
            label="MSSV (tên đăng nhập)"
            icon="id-card-outline"
            value={username}
            onChangeText={(value) => {
              setUsername(value);
              clear('username');
            }}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            onSubmitEditing={() => emailRef.current?.focus()}
            placeholder="Ví dụ: 261800009"
            error={errors.username}
          />
          <AuthInput
            ref={emailRef}
            label="Email"
            icon="mail-outline"
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              clear('email');
            }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            placeholder="ban@example.com"
            hint="Mã xác nhận sẽ được gửi tới email này."
            error={errors.email}
          />
          <PasswordInput
            ref={passwordRef}
            label="Mật khẩu"
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              clear('password');
            }}
            autoComplete="new-password"
            placeholder="Tạo mật khẩu"
            error={errors.password}
            showRules
          />
          <View>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: agreed }}
              onPress={() => {
                setAgreed((value) => !value);
                clear('agreed');
              }}
              style={styles.consent}
            >
              <View
                style={[
                  styles.box,
                  agreed && styles.boxOn,
                  errors.agreed && !agreed ? styles.boxError : null,
                ]}
              >
                {agreed ? <Ionicons name="checkmark" size={15} color="#fff" /> : null}
              </View>
              <Text style={styles.consentText}>
                Tôi đã đọc và đồng ý với{' '}
                <Text style={authStyles.link} onPress={() => openPage(TERMS_URL)}>
                  Điều khoản sử dụng
                </Text>{' '}
                và{' '}
                <Text style={authStyles.link} onPress={() => openPage(PRIVACY_URL)}>
                  Chính sách quyền riêng tư
                </Text>
                , bao gồm việc EduShift xử lý dữ liệu cá nhân của tôi theo Luật Bảo vệ dữ liệu cá nhân 2025.
              </Text>
            </Pressable>
            {errors.agreed ? <Text style={styles.consentError}>{errors.agreed}</Text> : null}
          </View>
          <ActionButton title="Gửi mã xác nhận" onPress={() => void submit()} busy={busy} />
        </>
      ) : (
        <>
          <OtpBoxes
            value={code}
            onChange={(value) => {
              setCode(value);
              setCodeError('');
            }}
            error={codeError}
          />
          <ActionButton title="Xác nhận và tạo tài khoản" onPress={() => void verify()} busy={busy} />
          <View style={authStyles.actions}>
            <TextAction
              title="Sửa thông tin"
              disabled={busy}
              onPress={() => {
                setStage('details');
                setCode('');
                setError('');
                setNotice('');
              }}
            />
            <TextAction
              title={resendIn > 0 ? `Gửi lại mã sau ${resendIn}s` : 'Gửi lại mã'}
              disabled={busy || resendIn > 0}
              onPress={() => void submit()}
            />
          </View>
        </>
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  consent: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 2 },
  box: {
    width: 22,
    height: 22,
    marginTop: 1,
    borderWidth: 1.5,
    borderColor: '#d9c3cc',
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  boxOn: { backgroundColor: colors.magenta, borderColor: colors.magenta },
  boxError: { borderColor: colors.red },
  consentText: { flex: 1, color: colors.ink, fontSize: 13, lineHeight: 20 },
  consentError: { marginTop: 6, marginLeft: 32, color: colors.red, fontSize: 13, fontWeight: '600' },
});
