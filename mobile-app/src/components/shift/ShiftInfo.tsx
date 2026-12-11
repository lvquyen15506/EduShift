import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDateTime, formatMoney, nextDayNote } from '../../lib/format';
import type { ShiftDetail } from '../../lib/types';
import { colors } from '../../theme';
import { OsmLocationMap } from '../OsmLocationMap';
import { cardStyles as card } from './card-styles';

/** Read-only part of the shift detail: hero, time and pay, map, description and match reasons. */
export function ShiftInfo({ shift }: { shift: ShiftDetail }) {
  return (
    <>
      <View style={styles.hero}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Xem hồ sơ ${shift.company_name}`}
          onPress={() => router.push({ pathname: '/employers/[id]', params: { id: shift.employer_id } })}
        >
          <Text style={styles.company}>{shift.company_name} · Xem hồ sơ →</Text>
        </Pressable>
        <Text style={styles.title}>{shift.title}</Text>
        <Text style={styles.location}>⌖ {shift.location}</Text>
        <View style={styles.score}>
          <Text style={styles.scoreText}>{shift.match_score}% phù hợp với bạn</Text>
        </View>
      </View>
      {shift.is_simulated ? (
        <Text style={styles.simulated} accessibilityRole="alert">
          Doanh nghiệp này do EduShift tạo để demo. Ca làm không có thật và không trả lương.
        </Text>
      ) : null}
      <View style={card.card}>
        <Text style={card.section}>Thông tin ca làm</Text>
        <Text style={card.line}>◷ {formatDateTime(shift.start_time, 'full')}</Text>
        <Text style={card.line}>
          Kết thúc: {formatDateTime(shift.end_time)}
          {nextDayNote(shift.start_time, shift.end_time)}
        </Text>
        <Text style={card.line}>Thu nhập: {formatMoney(shift.hourly_rate)}</Text>
        <Text style={card.line}>Cần tuyển: {shift.required_workers} người</Text>
        <Text style={styles.zone}>Giờ Việt Nam (GMT+7)</Text>
      </View>
      <View style={card.card}>
        <Text style={card.section}>Địa điểm làm việc</Text>
        <OsmLocationMap location={shift.location} latitude={shift.latitude} longitude={shift.longitude} />
      </View>
      <View style={card.card}>
        <Text style={card.section}>Mô tả công việc</Text>
        <Text style={card.body}>{shift.description || 'Doanh nghiệp chưa cập nhật mô tả.'}</Text>
        {shift.required_skills.length ? (
          <>
            <Text style={card.section}>Kỹ năng cần có</Text>
            <View style={card.tags}>
              {shift.required_skills.map((skill) => (
                <Text style={styles.tag} key={skill}>
                  {skill}
                </Text>
              ))}
            </View>
          </>
        ) : null}
      </View>
      <View style={card.card}>
        <Text style={card.section}>Vì sao phù hợp?</Text>
        {shift.match_reasons.map((reason) => (
          <Text style={card.ok} key={reason}>
            ✓ {reason}
          </Text>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  hero: { padding: 22, borderRadius: 18, backgroundColor: colors.blush, gap: 8 },
  company: { color: colors.magenta, fontSize: 13, fontWeight: '800' },
  title: { color: colors.ink, fontSize: 25, fontWeight: '800' },
  location: { color: colors.muted, fontSize: 13 },
  score: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.mint,
  },
  scoreText: { color: colors.green, fontSize: 13, fontWeight: '800' },
  simulated: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.blush,
    color: colors.ink,
    fontSize: 13,
    lineHeight: 19,
  },
  zone: { color: colors.muted, fontSize: 11 },
  tag: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: colors.blush,
    color: colors.magenta,
    fontSize: 12,
    fontWeight: '700',
  },
});
