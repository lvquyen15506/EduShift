import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Alert, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChangePasswordCard } from '../../components/ChangePasswordCard';
import { ActionButton, KeyboardView, LoadingView, Notice } from '../../components/Ui';
import { exportMyData } from '../../lib/account-data';
import { API_URL, api, errorMessage } from '../../lib/api';
import { contactSupport, openPage, PRIVACY_URL, TERMS_URL } from '../../lib/legal';
import { useSession } from '../../lib/session';
import { colors } from '../../theme';

type StudentAccount = {
  username: string | null;
  email: string | null;
  avatar_url: string | null;
  profile: {
    full_name: string;
    phone: string | null;
    university: string | null;
    major: string | null;
    skills: string | null;
    latitude: number | null;
    longitude: number | null;
    average_rating: number | null;
  };
};
type Field = 'full_name' | 'phone' | 'university' | 'major' | 'skills' | 'email';
const labels: [Field, string][] = [
  ['full_name', 'Họ và tên'],
  ['email', 'Email'],
  ['phone', 'Số điện thoại'],
  ['university', 'Trường học'],
  ['major', 'Ngành học'],
  ['skills', 'Kỹ năng (ngăn cách bằng dấu phẩy)'],
];

export default function Profile() {
  const { session, signOut, deleteAccount } = useSession();
  const [account, setAccount] = useState<StudentAccount | null>(null);
  const [fields, setFields] = useState<Record<Field, string>>({
    full_name: '',
    email: '',
    phone: '',
    university: '',
    major: '',
    skills: '',
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const next = await api<StudentAccount>('/api/auth/me', { token: session.access_token });
      setAccount(next);
      setFields({
        full_name: next.profile.full_name || '',
        email: next.email || '',
        phone: next.profile.phone || '',
        university: next.profile.university || '',
        major: next.profile.major || '',
        skills: next.profile.skills || '',
      });
      setLatitude(next.profile.latitude == null ? '' : String(next.profile.latitude));
      setLongitude(next.profile.longitude == null ? '' : String(next.profile.longitude));
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [session]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function save() {
    if (!session || busy) return;
    if (!fields.full_name.trim()) {
      setError('Họ và tên không được để trống.');
      return;
    }
    if (
      Boolean(latitude.trim()) !== Boolean(longitude.trim()) ||
      (latitude.trim() &&
        (!Number.isFinite(Number(latitude)) ||
          Math.abs(Number(latitude)) > 90 ||
          !Number.isFinite(Number(longitude)) ||
          Math.abs(Number(longitude)) > 180))
    ) {
      setError('Nhập đủ vĩ độ (-90 đến 90) và kinh độ (-180 đến 180), hoặc để trống cả hai.');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const next = await api<StudentAccount>('/api/auth/profile', {
        method: 'PATCH',
        token: session.access_token,
        body: {
          full_name: fields.full_name.trim(),
          email: fields.email.trim() || null,
          phone: fields.phone.trim(),
          university: fields.university.trim(),
          major: fields.major.trim(),
          skills: fields.skills.trim(),
        },
      });
      await api('/api/student/location', {
        method: 'PUT',
        token: session.access_token,
        body: {
          latitude: latitude.trim() ? Number(latitude) : null,
          longitude: longitude.trim() ? Number(longitude) : null,
        },
      });
      setAccount(next);
      setSuccess('Đã lưu hồ sơ.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function chooseAvatar() {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error('Hãy cho phép truy cập ảnh để đổi ảnh đại diện.');
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (picked.canceled) return;
      const context = ImageManipulator.manipulate(picked.assets[0].uri);
      context.resize({ width: 320, height: 320 });
      const rendered = await context.renderAsync();
      const image = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
      if (!image.base64) throw new Error('Không đọc được ảnh đã chọn.');
      const next = await api<StudentAccount>('/api/auth/avatar', {
        method: 'PATCH',
        token: session.access_token,
        body: { avatar_data: `data:image/jpeg;base64,${image.base64}` },
      });
      setAccount(next);
      setSuccess('Đã đổi ảnh đại diện.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function downloadData() {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await exportMyData(session.access_token);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    if (!deletePassword) {
      setError('Nhập mật khẩu để xác nhận xoá tài khoản.');
      return;
    }
    Alert.alert('Xoá tài khoản vĩnh viễn?', 'Hành động này không thể hoàn tác.', [
      { text: 'Huỷ', style: 'cancel' },
      { text: 'Xoá tài khoản', style: 'destructive', onPress: () => void removeAccount() },
    ]);
  }

  async function removeAccount() {
    if (busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await deleteAccount(deletePassword);
      router.replace('/login');
    } catch (cause) {
      setError(errorMessage(cause));
      setBusy(false);
    }
  }

  if (loading && !account) return <LoadingView />;
  if (!account)
    return (
      <Notice
        title="Không tải được hồ sơ"
        detail={error}
        onRetry={() => {
          void load();
        }}
      />
    );
  return (
    <KeyboardView>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Text style={styles.eyebrow}>TÀI KHOẢN SINH VIÊN</Text>
        <Text style={styles.heading}>Hồ sơ của tôi</Text>
        <View style={styles.avatarBox}>
          {account.avatar_url ? (
            <Image source={{ uri: API_URL + account.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.initial}>{account.profile.full_name.trim().slice(0, 1).toUpperCase()}</Text>
            </View>
          )}
          <Text style={styles.username}>{account.username || account.email}</Text>
          <Text style={styles.rating}>
            ★{' '}
            {account.profile.average_rating == null
              ? 'Chưa có đánh giá'
              : Number(account.profile.average_rating).toFixed(1) + '/5 từ doanh nghiệp'}
          </Text>
          <ActionButton
            title="Đổi ảnh đại diện"
            secondary
            onPress={() => {
              void chooseAvatar();
            }}
            busy={busy}
          />
        </View>
        <View style={styles.card}>
          {labels.map(([key, label]) => (
            <View key={key}>
              <Text style={styles.label}>{label}</Text>
              <TextInput
                style={styles.input}
                value={fields[key]}
                onChangeText={(value) => setFields((current) => ({ ...current, [key]: value }))}
                autoCapitalize={key === 'email' ? 'none' : 'sentences'}
                keyboardType={key === 'email' ? 'email-address' : key === 'phone' ? 'phone-pad' : 'default'}
              />
            </View>
          ))}
          <Text style={styles.label}>Vị trí gần đúng (tùy chọn)</Text>
          <Text style={styles.username}>
            Chỉ dùng để ước tính điểm khoảng cách. Doanh nghiệp không thấy tọa độ của bạn. Có thể xóa bằng
            cách để trống cả hai ô.
          </Text>
          <TextInput
            style={styles.input}
            value={latitude}
            onChangeText={setLatitude}
            keyboardType="numbers-and-punctuation"
            placeholder="Vĩ độ, ví dụ 21.0285"
          />
          <TextInput
            style={styles.input}
            value={longitude}
            onChangeText={setLongitude}
            keyboardType="numbers-and-punctuation"
            placeholder="Kinh độ, ví dụ 105.8542"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {success ? <Text style={styles.success}>{success}</Text> : null}
          <ActionButton
            title="Lưu hồ sơ"
            onPress={() => {
              void save();
            }}
            busy={busy}
          />
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>Quyền riêng tư và hỗ trợ</Text>
          <Text style={styles.link} onPress={() => openPage(TERMS_URL)}>
            Điều khoản sử dụng
          </Text>
          <Text style={styles.link} onPress={() => openPage(PRIVACY_URL)}>
            Chính sách quyền riêng tư
          </Text>
          <Text style={styles.link} onPress={contactSupport}>
            Liên hệ hỗ trợ
          </Text>
          <ActionButton
            title="Tải dữ liệu của tôi"
            secondary
            onPress={() => {
              void downloadData();
            }}
            busy={busy}
          />
        </View>
        <ChangePasswordCard />
        <ActionButton
          title="Đăng xuất"
          secondary
          onPress={() => {
            void signOut();
          }}
        />
        <View style={[styles.card, styles.danger]}>
          <Text style={styles.dangerTitle}>Xoá tài khoản</Text>
          <Text style={styles.username}>
            Thông tin cá nhân, ảnh đại diện, lịch, thông báo và tin nhắn sẽ bị xoá hoặc ẩn danh. Đơn ứng tuyển
            và đánh giá được giữ ở dạng ẩn danh để đối soát. Mọi phiên đăng nhập sẽ bị thu hồi và không thể
            khôi phục. Bạn nên tải dữ liệu của mình trước.
          </Text>
          {deleting ? (
            <>
              <TextInput
                style={styles.input}
                value={deletePassword}
                onChangeText={setDeletePassword}
                secureTextEntry
                autoCapitalize="none"
                placeholder="Nhập mật khẩu để xác nhận"
              />
              <ActionButton title="Xoá tài khoản vĩnh viễn" onPress={confirmDelete} busy={busy} />
              <Text
                style={styles.link}
                onPress={() => {
                  setDeleting(false);
                  setDeletePassword('');
                }}
              >
                Huỷ
              </Text>
            </>
          ) : (
            <ActionButton title="Xoá tài khoản" secondary onPress={() => setDeleting(true)} />
          )}
        </View>
      </ScrollView>
    </KeyboardView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: 18, paddingBottom: 42, gap: 14 },
  eyebrow: { color: colors.magenta, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  heading: { color: colors.ink, fontSize: 29, fontWeight: '800' },
  avatarBox: {
    alignItems: 'center',
    gap: 10,
    padding: 20,
    backgroundColor: '#fff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  avatar: { width: 92, height: 92, borderRadius: 46 },
  avatarFallback: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: colors.blush,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { color: colors.magenta, fontSize: 34, fontWeight: '800' },
  username: { color: colors.muted, fontSize: 13 },
  rating: { color: colors.magenta, fontSize: 14, fontWeight: '800' },
  card: {
    padding: 18,
    gap: 13,
    backgroundColor: '#fff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  label: { color: colors.ink, fontWeight: '700', fontSize: 12, marginBottom: 6 },
  input: {
    minHeight: 45,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 9,
    paddingHorizontal: 12,
    color: colors.ink,
  },
  link: { color: colors.magenta, fontSize: 14, fontWeight: '700' },
  danger: { borderColor: colors.red },
  dangerTitle: { color: colors.red, fontSize: 16, fontWeight: '800' },
  error: { color: colors.red, fontSize: 13 },
  success: { color: colors.green, fontSize: 13 },
});
