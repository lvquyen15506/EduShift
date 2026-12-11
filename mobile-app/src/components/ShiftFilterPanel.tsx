import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { parseVnDate, toVnDateInput } from '../lib/format';
import { EMPTY_FILTERS, type ShiftFilters } from '../lib/open-shifts';
import { colors } from '../theme';
import { ActionButton, Chip } from './Ui';

type Props = { applied: ShiftFilters; onApply: (next: ShiftFilters) => void };

/** Advanced filters; the draft is only sent to the server when the student taps "Áp dụng". */
export function ShiftFilterPanel({ applied, onApply }: Props) {
  // Dates are typed as dd/mm/yyyy here and converted to YYYY-MM-DD when applied.
  const [draft, setDraft] = useState({
    ...applied,
    dateFrom: toVnDateInput(applied.dateFrom),
    dateTo: toVnDateInput(applied.dateTo),
  });
  const [error, setError] = useState('');
  const set = <K extends keyof ShiftFilters>(key: K, value: ShiftFilters[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  function apply() {
    const from = draft.dateFrom.trim() ? parseVnDate(draft.dateFrom) : '';
    const to = draft.dateTo.trim() ? parseVnDate(draft.dateTo) : '';
    if (from === null || to === null) {
      setError('Ngày cần có dạng ngày/tháng/năm, ví dụ 31/12/2026.');
      return;
    }
    if (from && to && from > to) {
      setError('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.');
      return;
    }
    const rate = draft.minRate.trim();
    if (rate && (!Number.isFinite(Number(rate)) || Number(rate) < 0)) {
      setError('Lương tối thiểu phải là số không âm.');
      return;
    }
    setError('');
    onApply({ ...draft, dateFrom: from, dateTo: to, q: applied.q });
  }

  function clear() {
    const cleared = { ...EMPTY_FILTERS, q: applied.q };
    setDraft(cleared);
    setError('');
    onApply(cleared);
  }

  return (
    <View style={styles.panel}>
      <View style={styles.row}>
        <View style={styles.half}>
          <Text style={styles.label}>Từ ngày</Text>
          <TextInput
            style={styles.input}
            value={draft.dateFrom}
            onChangeText={(value) => set('dateFrom', value)}
            placeholder="01/12/2026"
            accessibilityLabel="Lọc từ ngày, dạng ngày/tháng/năm"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
        </View>
        <View style={styles.half}>
          <Text style={styles.label}>Đến ngày</Text>
          <TextInput
            style={styles.input}
            value={draft.dateTo}
            onChangeText={(value) => set('dateTo', value)}
            placeholder="31/12/2026"
            accessibilityLabel="Lọc đến ngày, dạng ngày/tháng/năm"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
        </View>
      </View>
      <Text style={styles.label}>Lương tối thiểu (đ/giờ)</Text>
      <TextInput
        style={styles.input}
        value={draft.minRate}
        onChangeText={(value) => set('minRate', value.replace(/[^0-9]/g, ''))}
        placeholder="Ví dụ 30000"
        accessibilityLabel="Lương tối thiểu mỗi giờ"
        keyboardType="number-pad"
        maxLength={9}
      />
      <Text style={styles.label}>Kỹ năng</Text>
      <TextInput
        style={styles.input}
        value={draft.skill}
        onChangeText={(value) => set('skill', value)}
        placeholder="Ví dụ Excel"
        accessibilityLabel="Lọc theo kỹ năng"
        maxLength={60}
      />
      <Text style={styles.label}>Sắp xếp</Text>
      <View style={styles.row}>
        <Chip
          label="Gần nhất"
          selected={draft.sort === 'start_time'}
          onPress={() => set('sort', 'start_time')}
        />
        <Chip
          label="Lương cao nhất"
          selected={draft.sort === 'rate_desc'}
          onPress={() => set('sort', 'rate_desc')}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <ActionButton title="Áp dụng bộ lọc" onPress={apply} />
      <ActionButton title="Xoá bộ lọc" secondary onPress={clear} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: 8,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
  },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  half: { flex: 1, minWidth: 130 },
  label: { color: colors.ink, fontSize: 12, fontWeight: '700', marginBottom: 4 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 9,
    paddingHorizontal: 12,
    color: colors.ink,
  },
  error: { color: colors.red, fontSize: 12 },
});
