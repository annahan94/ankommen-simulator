// Step 1.5 — voice check: each NPC speaks their opening line so Anna can confirm voices.
// Dev page only; not part of the MVP shell.

import { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform } from 'react-native';

const NPCS = [
  { id: 'cafe-antoine',   location: 'Café',      role: 'der Barista',      voice: 'Iapetus', line: "Hallo! Was darf's sein?" },
  { id: 'cafe-laura',     location: 'Café',      role: 'die Barista',      voice: 'Kore',    line: "Hallo! Was darf's sein?" },
  { id: 'bakery-daniel',  location: 'Bäckerei',  role: 'der Verkäufer',    voice: 'Orus',    line: "Der Nächste, bitte! Was darf's sein?" },
  { id: 'bakery-kim',     location: 'Bäckerei',  role: 'die Verkäuferin',  voice: 'Zephyr',  line: "Der Nächste, bitte! Was darf's sein?" },
  { id: 'spati-paul',     location: 'Späti',     role: 'der Kassierer',    voice: 'Fenrir',  line: 'Hallo.' },
  { id: 'spati-caro',     location: 'Späti',     role: 'die Kassiererin',  voice: 'Aoede',   line: 'Hallo.' },
] as const;

type NpcId = typeof NPCS[number]['id'];
type PlayState = 'idle' | 'loading' | 'playing' | 'error';

function pcm16ToFloat32(bytes: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const s = (bytes[i + 1] << 8) | bytes[i];
    out.push((s >= 32768 ? s - 65536 : s) / 32768);
  }
  return out;
}

async function playTts(voice: string, line: string): Promise<void> {
  const url = `/api/tts-smoke?voice=${encodeURIComponent(voice)}&text=${encodeURIComponent(line)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TTS error ${res.status}`);
  const { data } = (await res.json()) as { data: string; mimeType: string };
  const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
  const samples = pcm16ToFloat32(bytes);
  const ctx = new AudioContext({ sampleRate: 24000 });
  const buffer = ctx.createBuffer(1, samples.length, 24000);
  buffer.copyToChannel(new Float32Array(samples), 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  return new Promise<void>((resolve) => {
    src.onended = () => { ctx.close(); resolve(); };
    src.start();
  });
}

export default function VoicesDevScreen() {
  const [states, setStates] = useState<Record<NpcId, PlayState>>(
    Object.fromEntries(NPCS.map(n => [n.id, 'idle'])) as Record<NpcId, PlayState>,
  );

  const play = async (npc: typeof NPCS[number]) => {
    setStates(s => ({ ...s, [npc.id]: 'loading' }));
    try {
      await playTts(npc.voice, npc.line);
      setStates(s => ({ ...s, [npc.id]: 'idle' }));
    } catch {
      setStates(s => ({ ...s, [npc.id]: 'error' }));
    }
  };

  if (Platform.OS !== 'web') {
    return <View style={s.center}><Text>Web only</Text></View>;
  }

  let lastLocation = '';

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.container}>
      <Text style={s.title}>Step 1.5 — voice check</Text>
      <Text style={s.subtitle}>Tap Play on each NPC. Confirm the voice sounds natural in German, or note a replacement.</Text>

      {NPCS.map(npc => {
        const showHeader = npc.location !== lastLocation;
        lastLocation = npc.location;
        const state = states[npc.id];
        return (
          <View key={npc.id}>
            {showHeader && <Text style={s.locationHeader}>{npc.location}</Text>}
            <View style={s.row}>
              <View style={s.info}>
                <Text style={s.role}>{npc.role}</Text>
                <Text style={s.voice}>Voice: {npc.voice}</Text>
                <Text style={s.line}>"{npc.line}"</Text>
              </View>
              <TouchableOpacity
                style={[s.btn, state === 'loading' && s.btnLoading, state === 'error' && s.btnError]}
                onPress={() => play(npc)}
                disabled={state === 'loading'}
              >
                <Text style={s.btnText}>
                  {state === 'loading' ? '…' : state === 'error' ? 'Error' : 'Play'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f5f5f5' },
  container: { padding: 20, paddingBottom: 60 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700', marginBottom: 6 },
  subtitle: { fontSize: 14, color: '#555', marginBottom: 24 },
  locationHeader: { fontSize: 18, fontWeight: '600', color: '#333', marginTop: 20, marginBottom: 8, borderBottomWidth: 1, borderBottomColor: '#ddd', paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, padding: 14, marginBottom: 10, gap: 12 },
  info: { flex: 1 },
  role: { fontSize: 15, fontWeight: '600', color: '#111' },
  voice: { fontSize: 12, color: '#888', marginTop: 2 },
  line: { fontSize: 13, color: '#444', marginTop: 4, fontStyle: 'italic' },
  btn: { backgroundColor: '#2563eb', borderRadius: 8, paddingHorizontal: 18, paddingVertical: 10 },
  btnLoading: { backgroundColor: '#93c5fd' },
  btnError: { backgroundColor: '#ef4444' },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
});
