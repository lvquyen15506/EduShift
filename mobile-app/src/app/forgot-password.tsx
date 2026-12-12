import { useRef, useState } from 'react';
import { Link } from 'expo-router';
import { Text, View } from 'react-native';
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
import { ActionButton } from '../components/Ui';
import { api, errorMessage } from '../lib/api';
import { isValidNewPassword, PASSWORD_RULE_MESSAGE } from '../lib/password';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [stage, setStage] = useState<'request' | 'confirm' | 'done'>('request');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [resendIn, setResendIn] = useCountdown();
  const emailRef = useRef<InputRef>(null);
  const passwordRef = useRef<InputRef>(null);

  async function requestCode() {
    const value = email.trim();
    setError('');
    if (!value) {
      setEmailError('Vui lòng nhập email');
      return emailRef.current?.focus();
    }
    if (!EMAIL_PATTERN.test(value)) {
      setEmailError('Email chưa đúng định dạng, ví dụ ban@example.com');
      return emailRef.current?.focus();
    }
    setBusy(true);
    try {
      await api('/api/auth/password-reset/request', {
        method: 'POST',
        body: { email: value.toLowerCase() },
      });
      setStage('confirm');
      setResendIn(60);
      setNotice('Nếu email đã có tài khoản, mã OTP đã được gửi. Mã có hiệu lực trong 10 phút.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setError('');
    if (!/^\d{6}$/.test(code)) {
      setCodeError('Vui lòng nhập đủ 6 chữ số của mã xác nhận');
      return;
    }
    if (!password) {
      setPasswordError('Vui lòng nhập mật khẩu mới');
      return passwordRef.current?.focus();
    }
    if (!isValidNewPassword(password)) {
      setPasswordError(PASSWORD_RULE_MESSAGE);
      return passwordRef.current?.focus();
    }
    setBusy(true);
    try {
      await api('/api/auth/password-reset/confirm', {
        method: 'POST',
        body: { email: email.trim().toLowerCase(), code, new_password: password },
      });
      setStage('done');
      setNotice('Mật khẩu mới đã được lưu. Bạn có thể đăng nhập để tiếp tục.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      kicker="BẢO MẬT TÀI KHOẢN"
      title="Quên mật khẩu?"
      accent="Lấy lại trong một phút."
      eyebrow="BẢO MẬT TÀI KHOẢN"
      heading={stage === 'done' ? 'Đổi mật khẩu thành công' : 'Quên mật khẩu'}
      subtitle={
        stage === 'request'
          ? 'Nhập email đã đăng ký để nhận mã xác nhận.'
          : stage === 'confirm'
            ? `Nhập mã đã gửi đến ${email.trim()} và đặt mật khẩu mới.`
            : undefined
      }
      footer={
        <Text style={authStyles.footerText}>
          <Link href="/login" style={authStyles.link}>
            {stage === 'done' ? 'Đi đến đăng nhập' : 'Quay lại đăng nhập'}
          </Link>
        </Text>
      }
    >
      {notice && stage !== 'request' ? (
        <Banner tone="notice">
          <Text style={authStyles.bannerText}>{notice}</Text>
        </Banner>
      ) : null}
      {error ? (
        <Banner tone="error">
          <Text style={authStyles.bannerText}>{error}</Text>
        </Banner>
      ) : null}
      {stage === 'request' ? (
        <>
          <AuthInput
            ref={emailRef}
            label="Email"
            icon="mail-outline"
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setEmailError('');
            }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="send"
            onSubmitEditing={() => void requestCode()}
            placeholder="ban@example.com"
            error={emailError}
          />
          <ActionButton title="Gửi mã xác nhận" onPress={() => void requestCode()} busy={busy} />
        </>
      ) : null}
      {stage === 'confirm' ? (
        <>
          <OtpBoxes
            value={code}
            onChange={(value) => {
              setCode(value);
              setCodeError('');
            }}
            error={codeError}
          />
          <PasswordInput
            ref={passwordRef}
            label="Mật khẩu mới"
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setPasswordError('');
            }}
            autoComplete="new-password"
            placeholder="Tạo mật khẩu mới"
            error={passwordError}
            showRules
          />
          <ActionButton title="Đổi mật khẩu" onPress={() => void confirm()} busy={busy} />
          <View style={authStyles.actions}>
            <TextAction
              title="Sửa email"
              disabled={busy}
              onPress={() => {
                setStage('request');
                setNotice('');
                setError('');
              }}
            />
            <TextAction
              title={resendIn > 0 ? `Gửi lại mã sau ${resendIn}s` : 'Gửi lại mã'}
              disabled={busy || resendIn > 0}
              onPress={() => void requestCode()}
            />
          </View>
        </>
      ) : null}
    </AuthScreen>
  );
}
