import { useRef, useState } from 'react';
import { Link, Redirect, router } from 'expo-router';
import { Text } from 'react-native';
import {
  AuthInput,
  type InputRef,
  AuthScreen,
  authStyles,
  Banner,
  PasswordInput,
  TextAction,
} from '../components/AuthKit';
import { ActionButton, LoadingView } from '../components/Ui';
import { errorMessage } from '../lib/api';
import { openPage, SITE_URL } from '../lib/legal';
import { EMPLOYER_ACCOUNT_MESSAGE, useSession } from '../lib/session';

type Errors = { identifier?: string; password?: string };

export default function Login() {
  const { session, loading, signIn } = useSession();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const identifierRef = useRef<InputRef>(null);
  const passwordRef = useRef<InputRef>(null);
  if (loading) return <LoadingView />;
  if (session) return <Redirect href="/(tabs)/jobs" />;

  async function submit() {
    const next: Errors = {};
    if (!identifier.trim()) next.identifier = 'Vui lòng nhập email hoặc MSSV';
    if (!password) next.password = 'Vui lòng nhập mật khẩu';
    setErrors(next);
    setError('');
    if (next.identifier) return identifierRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    setBusy(true);
    try {
      await signIn(identifier.trim(), password);
      router.replace('/(tabs)/jobs');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      kicker="CHÀO MỪNG TRỞ LẠI"
      title="Lịch học, ca làm."
      accent="Một chỗ."
      eyebrow="ĐĂNG NHẬP"
      heading="Chào mừng trở lại"
      subtitle="Đăng nhập để xem ca làm và lịch học của bạn."
      footer={
        <Text style={authStyles.footerText}>
          Chưa có tài khoản?{' '}
          <Link href="/register" style={authStyles.link}>
            Đăng ký ngay
          </Link>
        </Text>
      }
    >
      {error ? (
        <Banner tone="error">
          <Text style={authStyles.bannerText}>{error}</Text>
          {error === EMPLOYER_ACCOUNT_MESSAGE ? (
            <TextAction title="Mở edushift.site" onPress={() => openPage(SITE_URL)} />
          ) : null}
        </Banner>
      ) : null}
      <AuthInput
        ref={identifierRef}
        label="Email hoặc MSSV"
        icon="person-outline"
        value={identifier}
        onChangeText={(value) => {
          setIdentifier(value);
          if (errors.identifier) setErrors({ ...errors, identifier: undefined });
        }}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="username"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        placeholder="ban@example.com hoặc 261800009"
        error={errors.identifier}
      />
      <PasswordInput
        ref={passwordRef}
        label="Mật khẩu"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          if (errors.password) setErrors({ ...errors, password: undefined });
        }}
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        placeholder="Nhập mật khẩu"
        error={errors.password}
        labelAside={
          <Link href="/forgot-password" style={authStyles.link}>
            Quên mật khẩu?
          </Link>
        }
      />
      <ActionButton title="Đăng nhập" onPress={() => void submit()} busy={busy} />
    </AuthScreen>
  );
}
