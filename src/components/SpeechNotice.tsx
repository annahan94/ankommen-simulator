import { StyleSheet, View } from 'react-native';
import { Text } from 'tamagui';

type Props = {
  message: string;
};

export default function SpeechNotice({ message }: Props) {
  return (
    <View style={s.wrap} testID="speech-notice">
      <Text style={s.text}>{message}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginBottom: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#F0F0F0' },
  text: { fontSize: 14, color: '#1A1A1A', textAlign: 'center' },
});
