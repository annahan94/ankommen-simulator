import { Sheet, Text } from 'tamagui';
import { ScrollView, View, StyleSheet } from 'react-native';
import type { VocabItem } from '../data/types';
import SpeakerButton, { DEFAULT_TTS_VOICE } from './SpeakerButton';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vocab: VocabItem[];
};

export default function VocabSheet({ open, onOpenChange, vocab }: Props) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      snapPoints={[70]}
      dismissOnSnapToBottom
    >
      <Sheet.Overlay />
      <Sheet.Handle />
      <Sheet.Container>
        <Sheet.ScrollView>
          <View style={s.container}>
            <Text style={s.sheetTitle}>
              Vocabulary and phrases for this mission
            </Text>

            {vocab.map((item, i) => (
              <View
                key={i}
                style={[s.row, i < vocab.length - 1 && s.rowBorder]}
              >
                <View style={s.wordBlock}>
                  <Text style={s.de}>
                    {item.de}
                    {item.plural?.de ? ` / ${item.plural.de}` : ''}
                  </Text>
                  <Text style={s.en}>
                    {item.en}
                    {item.plural?.en ? ` / ${item.plural.en}` : ''}
                  </Text>
                </View>
                {item.de ? <SpeakerButton text={item.de} voice={DEFAULT_TTS_VOICE} /> : null}
              </View>
            ))}
          </View>
        </Sheet.ScrollView>
      </Sheet.Container>
    </Sheet>
  );
}

const s = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32, gap: 0 },
  sheetTitle: { fontSize: 17, fontWeight: '600', marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ccc' },
  wordBlock: { flex: 1, gap: 2 },
  de: { fontSize: 16, fontWeight: '500' },
  en: { fontSize: 14, color: '#666' },
  speaker: { fontSize: 18, color: '#ccc' },
});
