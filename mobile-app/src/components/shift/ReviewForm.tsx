import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '../../theme';
import { ActionButton } from '../Ui';
import { cardStyles as card } from './card-styles';

type Props = { busy: boolean; onSubmit: (rating: number, comment: string) => void };

export function ReviewForm({ busy, onSubmit }: Props) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  return (
    <>
      <Text style={card.line}>Đánh giá doanh nghiệp (1–5 sao)</Text>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={`${value} sao`}
            accessibilityState={{ selected: value === rating }}
            onPress={() => setRating(value)}
            style={styles.star}
          >
            <Text style={styles.starText}>{value <= rating ? '★' : '☆'}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        style={card.input}
        placeholder="Nhận xét (không bắt buộc)"
        accessibilityLabel="Nhận xét về doanh nghiệp"
        value={comment}
        onChangeText={setComment}
        multiline
        maxLength={1000}
        editable={!busy}
      />
      <ActionButton title="Gửi đánh giá" onPress={() => onSubmit(rating, comment)} busy={busy} />
    </>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', gap: 4 },
  star: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  starText: { color: colors.magenta, fontSize: 28 },
});
