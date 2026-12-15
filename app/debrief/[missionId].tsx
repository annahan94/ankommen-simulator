import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Text } from 'tamagui';
import { fetchDebrief } from '../../src/gemini/client';
import type { DebriefResult } from '../../src/data/types';
import { getDebriefParams, clearDebriefParams } from '../../src/state/debriefData';

type Phase = 'loading' | 'done' | 'error';

export default function DebriefScreen() {
  const { missionId } = useLocalSearchParams<{ missionId: string }>();
  const [phase, setPhase] = useState<Phase>('loading');
  const [result, setResult] = useState<DebriefResult | null>(null);
  const calledRef = useRef(false);

  useEffect(() => {
    if (calledRef.current) return;
    calledRef.current = true;

    const params = getDebriefParams();
    if (!params) {
      // No params — user navigated directly; go back.
      router.replace('/' as any);
      return;
    }

    fetchDebrief(params)
      .then(res => {
        clearDebriefParams();
        setResult(res);
        setPhase('done');
      })
      .catch(() => {
        setPhase('error');
      });
  }, []);

  function retry() {
    calledRef.current = false;
    setPhase('loading');
    const params = getDebriefParams();
    if (!params) { router.replace('/' as any); return; }
    calledRef.current = true;
    fetchDebrief(params)
      .then(res => {
        clearDebriefParams();
        setResult(res);
        setPhase('done');
      })
      .catch(() => setPhase('error'));
  }

  if (phase === 'loading') {
    return (
      <View style={[s.flex, s.center]} testID="debrief-loading">
        <Text style={s.loadingText}>Leaving…</Text>
      </View>
    );
  }

  if (phase === 'error') {
    return (
      <View style={[s.flex, s.center]} testID="debrief-error">
        <Text style={s.errorText}>Something went wrong</Text>
        <TouchableOpacity style={s.retryBtn} onPress={retry} testID="debrief-retry">
          <Text style={s.retryLabel}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // 'done' — placeholder for 2.11b
  return (
    <View style={s.flex} testID="debrief-screen">
      <Text style={s.placeholder}>
        Debrief ready — {result?.tips?.length ?? 0} tips
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  loadingText: { fontSize: 18, color: '#666' },
  errorText: { fontSize: 16, color: '#666', marginBottom: 20 },
  retryBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
  },
  retryLabel: { color: '#fff', fontSize: 16, fontWeight: '600' },
  placeholder: { fontSize: 16, padding: 24 },
});
