import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity } from 'react-native';
import { Pause, Volume2, VolumeX } from 'lucide-react-native';
import { fetchTts } from '../gemini/client';
import { playPcmClip } from '../audio/player.web';

// Default voice for all non-NPC text-to-speech (vocab, hint, debrief).
export const DEFAULT_TTS_VOICE = 'Aoede';

type State = 'idle' | 'loading' | 'playing' | 'failed';

type Props = {
  text: string;
  voice?: string;
  onError?: (msg: string) => void;
};

export default function SpeakerButton({ text, voice = DEFAULT_TTS_VOICE, onError }: Props) {
  const [state, setState] = useState<State>('idle');
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (state !== 'failed') return;
    const id = setTimeout(() => setState('idle'), 3000);
    return () => clearTimeout(id);
  }, [state]);

  async function handlePress() {
    if (state === 'loading') return;

    if (state === 'playing') {
      stopRef.current?.();
      return;
    }

    setState('loading');
    const clip = await fetchTts(text, voice);
    if (!clip) {
      setState('failed');
      onError?.('Connection lost, try again later');
      return;
    }

    setState('playing');
    stopRef.current = playPcmClip(clip.data, () => {
      setState('idle');
      stopRef.current = null;
    });
  }

  if (state === 'failed') {
    return (
      <TouchableOpacity onPress={handlePress} style={s.btn} accessibilityLabel="Retry pronunciation">
        <VolumeX size={18} color="#ccc" />
      </TouchableOpacity>
    );
  }

  if (state === 'loading') {
    return <ActivityIndicator size="small" color="#999" style={s.spinner} />;
  }

  return (
    <TouchableOpacity onPress={handlePress} style={s.btn} accessibilityLabel="Play pronunciation">
      {state === 'playing'
        ? <Pause size={18} color="#555" />
        : <Volume2 size={18} color="#555" />
      }
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  btn: { padding: 4 },
  spinner: { width: 26, height: 26 },
});
