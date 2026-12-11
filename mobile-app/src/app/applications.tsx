import { useCallback, useMemo, useState } from 'react';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { LoadingView, Notice, StatusBadge } from '../components/Ui';
import { api, errorMessage } from '../lib/api';
import {
  applicationGroup,
  GROUP_TITLES,
  type ApplicationGroup,
  type StudentApplication,
} from '../lib/applications';
import { formatDateTime, formatMoney, overnightEnd } from '../lib/format';
import { useSession } from '../lib/session';
import { colors } from '../theme';

const GROUP_ORDER: ApplicationGroup[] = ['upcoming', 'waiting', 'closed'];

type Section = { key: ApplicationGroup; title: string; data: StudentApplication[] };

function groupApplications(items: StudentApplication[]): Section[] {
  return GROUP_ORDER.map((key) => ({
    key,
    title: GROUP_TITLES[key],
    data: items.filter((item) => applicationGroup(item) === key),
  })).filter((section) => section.data.length > 0);
}

function ApplicationCard({ item }: { item: StudentApplication }) {
  const reason = item.cancellation_reason;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${item.company_name}. Xem chi tiết ca làm`}
      onPress={() => router.push({ pathname: '/jobs/[id]', params: { id: item.shift_id } })}
      style={styles.card}
    >
      <Text style={styles.company}>{item.company_name}</Text>
      <Text style={styles.title}>{item.title}</Text>
      <Text style={styles.meta}>
        ◷ {formatDateTime(item.start_time)}
        {overnightEnd(item.start_time, item.end_time)}
      </Text>
      <Text style={styles.meta}>⌖ {item.location}</Text>
      <Text style={styles.meta}>{formatMoney(item.hourly_rate)}</Text>
      <StatusBadge status={item.status} />
      {reason ? <Text style={styles.reason}>Lý do: {reason}</Text> : null}
    </Pressable>
  );
}

export default function MyApplications() {
  const { session, loading: sessionLoading } = useSession();
  const [items, setItems] = useState<StudentApplication[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (refresh = false) => {
      if (!session) return;
      if (refresh) setRefreshing(true);
      else setLoading(true);
      try {
        setItems(
          await api<StudentApplication[]>('/api/student/applications', { token: session.access_token }),
        );
        setError('');
      } catch (cause) {
        setError(errorMessage(cause));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [session],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const sections = useMemo(() => groupApplications(items || []), [items]);

  if (sessionLoading) return <LoadingView />;
  if (!session) return <Redirect href="/login" />;
  if (loading && !items) return <LoadingView />;
  if (error && !items)
    return (
      <Notice
        title="Không tải được ca của bạn"
        detail={error}
        onRetry={() => {
          void load();
        }}
      />
    );
  return (
    <SectionList
      style={styles.screen}
      contentContainerStyle={styles.content}
      sections={sections}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <ApplicationCard item={item} />}
      renderSectionHeader={({ section }) => (
        <Text style={styles.section} accessibilityRole="header">
          {section.title} ({section.data.length})
        </Text>
      )}
      stickySectionHeadersEnabled={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void load(true);
          }}
          tintColor={colors.magenta}
        />
      }
      ListHeaderComponent={
        <View>
          <Text style={styles.heading}>Ca của tôi</Text>
          <Text style={styles.subtitle}>Đơn ứng tuyển, lời mời và các ca bạn đã nhận.</Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
      }
      ListEmptyComponent={
        <Notice
          title="Bạn chưa có ca nào"
          detail="Ứng tuyển một ca ở tab Việc phù hợp, đơn của bạn sẽ hiện ở đây."
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: 18, paddingBottom: 40 },
  heading: { color: colors.ink, fontSize: 27, fontWeight: '800' },
  subtitle: { marginTop: 6, color: colors.muted, fontSize: 14, lineHeight: 21 },
  error: { marginTop: 10, color: colors.red, fontSize: 13 },
  section: { marginTop: 22, marginBottom: 10, color: colors.ink, fontSize: 17, fontWeight: '800' },
  card: {
    marginBottom: 10,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    gap: 5,
  },
  company: { color: colors.magenta, fontSize: 12, fontWeight: '800' },
  title: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  meta: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  reason: { color: colors.red, fontSize: 12, lineHeight: 18 },
});
