import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDateTime, formatMoney, overnightEnd } from '../lib/format';
import type { Shift } from '../lib/types';
import { colors } from '../theme';
import { StatusBadge } from './Ui';

export function ShiftCard({ shift }: { shift: Shift }) {
  const rate = formatMoney(shift.hourly_rate);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${shift.title}, ${shift.company_name}, ${rate}. Xem chi tiết ca làm`}
      onPress={() => router.push({ pathname: '/jobs/[id]', params: { id: shift.id } })}
      style={styles.card}
    >
      <View style={styles.top}>
        <Text style={styles.company}>{shift.company_name}</Text>
        {shift.match_score != null ? (
          <View style={styles.score}>
            <Text style={styles.scoreText}>{shift.match_score}% phù hợp</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.title}>{shift.title}</Text>
      <Text style={styles.meta}>⌖ {shift.location}</Text>
      <Text style={styles.meta}>
        ◷ {formatDateTime(shift.start_time)}
        {overnightEnd(shift.start_time, shift.end_time)}
      </Text>
      {shift.application_status ? <StatusBadge status={shift.application_status} /> : null}
      <View style={styles.bottom}>
        <Text style={styles.rate}>{rate}</Text>
        <Text style={styles.details}>Xem chi tiết →</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 12,
    padding: 17,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    gap: 7,
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  company: { flex: 1, color: colors.magenta, fontSize: 12, fontWeight: '800' },
  score: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20, backgroundColor: colors.mint },
  scoreText: { color: colors.green, fontSize: 11, fontWeight: '800' },
  title: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  meta: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  bottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 7,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  rate: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  details: { color: colors.magenta, fontSize: 12, fontWeight: '700' },
});
