import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'tamagui';
import { useCallback, useRef, useState } from 'react';
import type { VocabItem } from '../data/types';
import SpeakerButton, { DEFAULT_TTS_VOICE } from './SpeakerButton';
import SpeechNotice from './SpeechNotice';
import BottomDrawer from './BottomDrawer';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vocab: VocabItem[];
};

const SHEET_HEIGHT = 360;

export default function VocabSheet({ open, onOpenChange, vocab }: Props) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleError = useCallback((msg: string) => {
    setErrorMsg(msg);
    if (errorTimer.current) clearTimeout(errorTimer.current);
    errorTimer.current = setTimeout(() => setErrorMsg(null), 3000);
  }, []);

  return (
    <BottomDrawer open={open} onOpenChange={onOpenChange} height={SHEET_HEIGHT} overlayTestId="vocab-sheet-overlay">
      <ScrollView contentContainerStyle={s.container}>
        <Text style={s.sheetTitle}>Vocabulary and phrases for this mission</Text>
        {vocab.map((item, i) => (
          <View key={i} style={[s.row, i < vocab.length - 1 && s.rowBorder]}>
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
    </BottomDrawer>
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
});
