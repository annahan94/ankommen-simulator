import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'tamagui';
import type { VocabItem } from '../data/types';
import SpeakerButton, { DEFAULT_TTS_VOICE } from './SpeakerButton';
import SpeechNotice from './SpeechNotice';

type Props = {
  vocab: VocabItem[];
  header?: string;
};

export default function VocabList({ vocab, header }: Props) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleError = useCallback((msg: string) => {
    setErrorMsg(msg);
    if (errorTimer.current) clearTimeout(errorTimer.current);
    errorTimer.current = setTimeout(() => setErrorMsg(null), 3000);
  }, []);

  return (
    <>
      <ScrollView contentContainerStyle={s.container}>
        {header ? <Text style={s.header}>{header}</Text> : null}
        {vocab.map((item, i) => {
          // Shown and spoken: singular, plus the plural when there is one.
          const line = item.de && item.plural?.de ? `${item.de} / ${item.plural.de}` : item.de;
          return (
          <View key={i} style={[s.row, i < vocab.length - 1 && s.rowBorder]}>
            <View style={s.wordBlock}>
              <Text style={s.de}>{line}</Text>
              <Text style={s.en}>
                {item.en}
                {item.plural?.en ? ` / ${item.plural.en}` : ''}
              </Text>
            </View>
            {line ? <SpeakerButton text={line} voice={DEFAULT_TTS_VOICE} onError={handleError} /> : null}
          </View>
          );
        })}
      </ScrollView>
      {errorMsg && <SpeechNotice message={errorMsg} />}
    </>
  );
}

const s = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  header: { fontSize: 17, fontWeight: '600', marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ccc' },
  wordBlock: { flex: 1, gap: 2 },
  de: { fontSize: 16, fontWeight: '500' },
  en: { fontSize: 14, color: '#666' },
});
