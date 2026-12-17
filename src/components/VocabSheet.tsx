import { Sheet, Text } from 'tamagui';
import { ScrollView, View, StyleSheet } from 'react-native';
import { useCallback, useRef, useState } from 'react';
import type { VocabItem } from '../data/types';
import SpeakerButton, { DEFAULT_TTS_VOICE } from './SpeakerButton';
import SpeechNotice from './SpeechNotice';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vocab: VocabItem[];
};

export default function VocabSheet({ open, onOpenChange, vocab }: Props) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleError = useCallback((msg: string) => {
    setErrorMsg(msg);
    if (errorTimer.current) clearTimeout(errorTimer.current);
    errorTimer.current = setTimeout(() => setErrorMsg(null), 3000);
  }, []);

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
        <View style={s.sheetInner}>
          <ScrollView contentContainerStyle={s.container}>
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
                {item.de ? <SpeakerButton text={item.de} voice={DEFAULT_TTS_VOICE} onError={handleError} /> : null}
              </View>
            ))}
          </ScrollView>
          {errorMsg && <SpeechNotice message={errorMsg} />}
        </View>
      </Sheet.Container>
    </Sheet>
  );
}

const s = StyleSheet.create({
  sheetInner: { flex: 1 },
  container: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32, gap: 0 },
  sheetTitle: { fontSize: 17, fontWeight: '600', marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ccc' },
  wordBlock: { flex: 1, gap: 2 },
  de: { fontSize: 16, fontWeight: '500' },
  en: { fontSize: 14, color: '#666' },
  speaker: { fontSize: 18, color: '#ccc' },
});
