import { StyleSheet } from 'react-native';
import { colors } from '../../theme';

/** Styles shared by the cards on the shift detail screen. */
export const cardStyles = StyleSheet.create({
  card: {
    padding: 19,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    gap: 10,
  },
  section: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  line: { color: colors.muted, fontSize: 13, lineHeight: 21 },
  body: { color: colors.muted, fontSize: 14, lineHeight: 22 },
  ok: { color: colors.green, fontSize: 13, lineHeight: 20 },
  error: { color: colors.red, fontSize: 13, lineHeight: 20 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  input: {
    minHeight: 70,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 9,
    padding: 10,
    color: colors.ink,
    textAlignVertical: 'top',
  },
});
