import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ShiftCard } from '../../components/ShiftCard';
import { ShiftFilterPanel } from '../../components/ShiftFilterPanel';
import { ActionButton, KeyboardView, LoadingView, Notice } from '../../components/Ui';
import { api, errorMessage } from '../../lib/api';
import { EMPTY_FILTERS, useOpenShifts, type ShiftFilters } from '../../lib/open-shifts';
import { useSession } from '../../lib/session';
import type { StudentDashboard } from '../../lib/types';
import { colors } from '../../theme';

type FollowedEmployer = { id: string; name: string; rating: number | null };

const SEARCH_DELAY_MS = 400;

function MyShiftsLink({ stats }: { stats: StudentDashboard['stats'] | undefined }) {
  const detail = stats
    ? `${stats.accepted_applications} đã nhận · ${stats.pending_applications} đang chờ`
    : 'Xem đơn ứng tuyển và lời mời';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ca của tôi. ${detail}`}
      onPress={() => router.push('/applications')}
      style={styles.myShifts}
    >
      <View style={styles.flex}>
        <Text style={styles.myShiftsTitle}>Ca của tôi</Text>
        <Text style={styles.meta}>{detail}</Text>
      </View>
      <Text style={styles.details}>Xem →</Text>
    </Pressable>
  );
}

export default function Jobs() {
  const { session } = useSession();
  const [data, setData] = useState<StudentDashboard | null>(null);
  const [followed, setFollowed] = useState<FollowedEmployer[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dashboardError, setDashboardError] = useState('');
  const [filters, setFilters] = useState<ShiftFilters>(EMPTY_FILTERS);
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const shifts = useOpenShifts(filters);
  const { reload: reloadShifts } = shifts;

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) => (current.q === search.trim() ? current : { ...current, q: search.trim() }));
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const loadDashboard = useCallback(async () => {
    if (!session) return;
    try {
      const next = await api<StudentDashboard>('/api/student/dashboard', { token: session.access_token });
      const companies = await api<FollowedEmployer[]>('/api/student/followed-employers', {
        token: session.access_token,
      }).catch(() => []);
      setFollowed(companies);
      setData(next);
      setDashboardError('');
    } catch (cause) {
      setDashboardError(errorMessage(cause));
    } finally {
      setDashboardLoading(false);
    }
  }, [session]);
  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard]),
  );

  async function refresh() {
    setRefreshing(true);
    await Promise.all([loadDashboard(), reloadShifts()]);
    setRefreshing(false);
  }

  if (dashboardLoading && !data && shifts.loading) return <LoadingView />;

  const activeFilters = Boolean(
    filters.dateFrom || filters.dateTo || filters.minRate || filters.skill || filters.sort !== 'start_time',
  );
  const suggestions = data?.recommended_shifts || [];

  const header = (
    <View>
      <Text style={styles.eyebrow}>EDUMATCH CHO SINH VIÊN</Text>
      <Text style={styles.heading}>Việc làm hợp lịch</Text>
      <Text style={styles.subtitle}>Các ca không trùng lịch học, xếp theo Match Score của bạn.</Text>
      <MyShiftsLink stats={data?.stats} />
      {followed.length ? (
        <>
          <Text style={styles.section}>Doanh nghiệp đang theo dõi</Text>
          {followed.map((company) => (
            <Pressable
              key={company.id}
              accessibilityRole="button"
              accessibilityLabel={`Xem hồ sơ ${company.name}`}
              onPress={() => router.push({ pathname: '/employers/[id]', params: { id: company.id } })}
              style={styles.followed}
            >
              <Text style={styles.company}>{company.name}</Text>
              <Text style={styles.meta}>
                ★ {company.rating == null ? 'Chưa có đánh giá' : Number(company.rating).toFixed(1) + '/5'} ·
                Xem hồ sơ →
              </Text>
            </Pressable>
          ))}
        </>
      ) : null}
      <Text style={styles.section}>Gợi ý cho bạn</Text>
      {dashboardError ? (
        <Notice
          title="Không tải được gợi ý"
          detail={dashboardError}
          onRetry={() => {
            void loadDashboard();
          }}
        />
      ) : suggestions.length ? (
        suggestions.map((shift) => <ShiftCard key={shift.id} shift={shift} />)
      ) : (
        <Text style={styles.meta}>Chưa có ca phù hợp. Hãy cập nhật lịch học để nhận gợi ý tốt hơn.</Text>
      )}
      <Text style={styles.section}>Tất cả ca đang mở</Text>
      <TextInput
        style={styles.search}
        value={search}
        onChangeText={setSearch}
        placeholder="Tìm theo tên ca, doanh nghiệp, địa điểm"
        accessibilityLabel="Tìm kiếm ca làm"
        returnKeyType="search"
        autoCorrect={false}
        maxLength={100}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={showFilters ? 'Ẩn bộ lọc' : 'Hiện bộ lọc'}
        accessibilityState={{ expanded: showFilters }}
        onPress={() => setShowFilters((value) => !value)}
        style={styles.filterToggle}
      >
        <Text style={styles.details}>
          {showFilters ? 'Ẩn bộ lọc' : activeFilters ? 'Bộ lọc (đang bật)' : 'Bộ lọc và sắp xếp'}
        </Text>
      </Pressable>
      {showFilters ? (
        <ShiftFilterPanel
          applied={filters}
          onApply={(next) => setFilters((current) => ({ ...next, q: current.q }))}
        />
      ) : null}
      <Text style={styles.count} accessibilityLiveRegion="polite">
        {shifts.total === null ? '' : `${shifts.total} ca phù hợp bộ lọc`}
      </Text>
    </View>
  );

  return (
    <KeyboardView>
      <FlatList
        style={styles.screen}
        data={shifts.items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ShiftCard shift={item} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReached={() => {
          void shifts.loadMore();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void refresh();
            }}
            tintColor={colors.magenta}
          />
        }
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        ListEmptyComponent={
          shifts.loading ? (
            <ActivityIndicator color={colors.magenta} style={styles.spinner} />
          ) : shifts.error ? (
            <Notice
              title="Không tải được danh sách ca"
              detail={shifts.error}
              onRetry={() => {
                void shifts.reload();
              }}
            />
          ) : (
            <Notice
              title="Không có ca nào"
              detail="Thử đổi từ khoá, nới bộ lọc hoặc kéo xuống để tải lại khi có ca mới."
            />
          )
        }
        ListFooterComponent={
          shifts.loadingMore ? (
            <ActivityIndicator color={colors.magenta} style={styles.spinner} />
          ) : shifts.moreError ? (
            <View style={styles.footer}>
              <Text style={styles.error}>{shifts.moreError}</Text>
              <ActionButton
                title="Tải thêm"
                secondary
                onPress={() => {
                  void shifts.loadMore(true);
                }}
              />
            </View>
          ) : undefined
        }
      />
    </KeyboardView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: 18, paddingBottom: 40 },
  eyebrow: { color: colors.magenta, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  heading: { marginTop: 6, color: colors.ink, fontSize: 29, fontWeight: '800' },
  subtitle: { marginTop: 6, color: colors.muted, fontSize: 14, lineHeight: 21 },
  myShifts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    marginTop: 18,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.magenta,
    backgroundColor: colors.blush,
  },
  myShiftsTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  section: { marginTop: 26, marginBottom: 12, color: colors.ink, fontSize: 18, fontWeight: '800' },
  followed: {
    marginBottom: 8,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    gap: 5,
  },
  company: { color: colors.magenta, fontSize: 12, fontWeight: '800' },
  meta: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  details: { color: colors.magenta, fontSize: 13, fontWeight: '700' },
  search: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: '#fff',
    color: colors.ink,
  },
  filterToggle: { minHeight: 44, justifyContent: 'center' },
  count: { marginVertical: 10, color: colors.muted, fontSize: 12 },
  spinner: { marginVertical: 24 },
  footer: { gap: 10, alignItems: 'center', paddingVertical: 12 },
  error: { color: colors.red, fontSize: 13 },
});
