import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Text } from 'tamagui';
import { getMissions, getLocations } from '../../src/data/load';
import type { Npc } from '../../src/data/types';
import { selectNpc } from '../../src/live/selectNpc';
import { LiveSession } from '../../src/live/session';
import MicPermissionScreen from '../../src/components/MicPermissionScreen';
import { sharedPlayer } from '../../src/audio/sharedPlayer.web';

type Phase = 'checking' | 'permission' | 'connecting' | 'failed' | 'active';

type Bubble = {
  id: string;
  speaker: 'npc';
  text: string;
};

const missions = getMissions();
const locations = getLocations();

export default function ConversationScreen() {
  const { missionId } = useLocalSearchParams<{ missionId: string }>();
  const [phase, setPhase] = useState<Phase>('checking');
  const [npc, setNpc] = useState<Npc | null>(null);

  // Bubble state
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [pendingNpcText, setPendingNpcText] = useState('');
  const [isNpcPlaying, setIsNpcPlaying] = useState(false);

  // Refs: avoid stale closures in WebSocket callbacks
  const pendingNpcTextRef = useRef('');
  const npcAudioBytesRef = useRef<Uint8Array[]>([]);
  const replayTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRef = useRef<LiveSession | null>(null);
  const connectAttempt = useRef(0);

  const mission = missions.find(m => m.id === missionId);
  const location = mission ? locations.find(l => l.id === mission.locationId) : null;

  // --- Phase 1: check mic permission ---
  useEffect(() => {
    if (phase !== 'checking') return;
    async function check() {
      try {
        const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        setPhase(result.state === 'granted' ? 'connecting' : 'permission');
      } catch {
        setPhase('permission');
      }
    }
    check();
  }, [phase]);

  // --- Phase 2: fetch token + npc-prompt, open LiveSession ---
  useEffect(() => {
    if (phase !== 'connecting') return;
    const attempt = ++connectAttempt.current;
    let cancelled = false;
    let handedOff = false; // true when setupComplete fired — session lives on in active phase
    let session: LiveSession | null = null;

    const timer = setTimeout(() => {
      if (!cancelled) {
        session?.close();
        setPhase('failed');
      }
    }, 10000);

    async function connect() {
      try {
        const npcPick = selectNpc(missionId ?? '');
        const [tokenRes, promptRes] = await Promise.all([
          fetch('/api/live-token', { method: 'POST' }),
          fetch(`/api/npc-prompt?missionId=${encodeURIComponent(missionId ?? '')}`),
        ]);
        if (!tokenRes.ok || !promptRes.ok) throw new Error('fetch failed');
        const tokenData: { name?: string } = await tokenRes.json();
        const promptData: {
          systemInstruction?: string;
          languageReminder?: string;
          voiceName?: string;
        } = await promptRes.json();
        if (!tokenData.name || !promptData.systemInstruction) throw new Error('data missing');
        if (cancelled || attempt !== connectAttempt.current) return;

        // Reset audio state for this connection
        pendingNpcTextRef.current = '';
        npcAudioBytesRef.current = [];

        session = new LiveSession(
          tokenData.name,
          {
            systemInstruction: promptData.systemInstruction,
            voiceName: promptData.voiceName ?? 'Puck',
          },
          {
            onSetupComplete() {
              if (cancelled || attempt !== connectAttempt.current) return;
              clearTimeout(timer);
              handedOff = true; // don't close session in cleanup
              sessionRef.current = session;
              setNpc(npcPick);
              setPhase('active');
            },
            onTranscript(text) {
              if (cancelled && !handedOff) return;
              pendingNpcTextRef.current += text;
              setPendingNpcText(pendingNpcTextRef.current);
            },
            onAudioChunk(bytes) {
              if (cancelled && !handedOff) return;
              sharedPlayer.queue(bytes);
              npcAudioBytesRef.current.push(bytes);
              setIsNpcPlaying(true);
            },
            onTurnComplete() {
              if (cancelled && !handedOff) return;
              const finalText = pendingNpcTextRef.current;
              pendingNpcTextRef.current = '';
              setPendingNpcText('');
              if (finalText.trim()) {
                setBubbles(prev => [
                  ...prev,
                  { id: Date.now().toString(), speaker: 'npc', text: finalText.trim() },
                ]);
              }
              setIsNpcPlaying(false);
            },
            onClose() {},
            onError() {
              if (!cancelled || handedOff) {
                if (attempt === connectAttempt.current) {
                  clearTimeout(timer);
                  setPhase('failed');
                }
              }
            },
          },
        );
      } catch {
        if (!cancelled && attempt === connectAttempt.current) {
          clearTimeout(timer);
          setPhase('failed');
        }
      }
    }
    connect();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      // Only close the session if we haven't handed it off to the active phase
      if (!handedOff) {
        session?.close();
        sessionRef.current = null;
      }
    };
  }, [phase, missionId]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      sessionRef.current?.close();
      if (replayTimeoutRef.current) clearTimeout(replayTimeoutRef.current);
    };
  }, []);

  const replayNpcAudio = useCallback(() => {
    if (isNpcPlaying || npcAudioBytesRef.current.length === 0) return;
    for (const chunk of npcAudioBytesRef.current) {
      sharedPlayer.queue(chunk);
    }
    setIsNpcPlaying(true);
    const totalBytes = npcAudioBytesRef.current.reduce((n, c) => n + c.length, 0);
    const durationMs = Math.max(500, (totalBytes / 2 / 24000) * 1000);
    replayTimeoutRef.current = setTimeout(() => setIsNpcPlaying(false), durationMs);
  }, [isNpcPlaying]);

  if (!mission || !location) {
    return (
      <View style={[s.flex, s.center]}>
        <Text>Mission not found</Text>
      </View>
    );
  }

  if (phase === 'checking') return <View style={s.flex} />;

  if (phase === 'permission') {
    return (
      <MicPermissionScreen
        onGranted={() => setPhase('connecting')}
        onDecline={() => router.back()}
      />
    );
  }

  const AppBar = ({ titleDe, titleEn }: { titleDe: string; titleEn: string }) => (
    <View style={s.appBar}>
      <TouchableOpacity
        onPress={() => {
          sessionRef.current?.close();
          router.back();
        }}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      >
        <Text style={s.close}>✕</Text>
      </TouchableOpacity>
      <View style={s.appBarTitles}>
        <Text style={s.appBarDe}>{titleDe}</Text>
        <Text style={s.appBarEn}>{titleEn}</Text>
      </View>
    </View>
  );

  if (phase === 'connecting') {
    return (
      <View style={s.flex}>
        <AppBar titleDe={location.name.de ?? ''} titleEn={location.name.en ?? ''} />
        <View style={s.divider} />
        <View style={[s.flex, s.center]}>
          <Text style={s.missionDe}>{mission.title.de}</Text>
          <Text style={s.missionEn}>{mission.title.en}</Text>
          <ActivityIndicator size="large" style={{ marginTop: 32 }} />
        </View>
      </View>
    );
  }

  if (phase === 'failed') {
    return (
      <View style={s.flex}>
        <AppBar titleDe={location.name.de ?? ''} titleEn={location.name.en ?? ''} />
        <View style={s.divider} />
        <View style={[s.flex, s.center]}>
          <Text style={s.warningIcon}>⚠</Text>
          <Text style={s.failedLabel}>Connection failed</Text>
          <View style={s.ctaRow}>
            <Button
              onPress={() => {
                setBubbles([]);
                setPendingNpcText('');
                setIsNpcPlaying(false);
                setPhase('connecting');
              }}
            >
              Try again
            </Button>
          </View>
        </View>
      </View>
    );
  }

  // phase === 'active'
  const allBubbles = [
    ...bubbles,
    ...(pendingNpcText ? [{ id: 'pending', speaker: 'npc' as const, text: pendingNpcText }] : []),
  ];
  const lastNpcBubbleId = allBubbles.length > 0 ? allBubbles[allBubbles.length - 1].id : null;

  return (
    <View style={s.flex}>
      {/* App bar */}
      <AppBar
        titleDe={`${location.name.de}: ${mission.title.de}`}
        titleEn={`${location.name.en}: ${mission.title.en}`}
      />
      <View style={s.divider} />

      {/* NPC banner */}
      {npc && (
        <View style={s.npcBanner}>
          <Text style={s.npcRoleDe}>{npc.role.de}</Text>
          <Text style={s.npcRoleEn}>{npc.role.en}</Text>
        </View>
      )}

      {/* Bubble list */}
      <ScrollView style={s.flex} contentContainerStyle={s.bubbleList}>
        {allBubbles.map(b => {
          const isLast = b.id === lastNpcBubbleId;
          return (
            <View key={b.id} style={s.npcBubbleRow}>
              <View style={s.npcBubble}>
                <Text style={s.bubbleText}>{b.text}</Text>
              </View>
              <TouchableOpacity
                onPress={isLast ? replayNpcAudio : undefined}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={s.speakerBtn}
              >
                <Text style={s.speakerIcon}>
                  {isLast && isNpcPlaying ? '⏸' : '▶'}
                </Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>

      {/* Footer — Speak visible but inactive (fence for 2.6) */}
      <View style={s.footer}>
        <View style={s.ctaRow}>
          <Button disabled>Speak</Button>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#fff' },
  center: { alignItems: 'center', justifyContent: 'center' },
  appBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, gap: 12,
  },
  close: { fontSize: 18 },
  appBarTitles: { flex: 1 },
  appBarDe: { fontSize: 16, fontWeight: '600' },
  appBarEn: { fontSize: 12, color: '#666' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#ccc' },
  missionDe: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  missionEn: { fontSize: 15, color: '#666', marginTop: 4, textAlign: 'center' },
  warningIcon: { fontSize: 40, marginBottom: 16 },
  failedLabel: { fontSize: 18, fontWeight: '600', marginBottom: 24 },
  ctaRow: { width: 200 },
  npcBanner: {
    paddingHorizontal: 16, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ccc',
  },
  npcRoleDe: { fontSize: 14, fontWeight: '600' },
  npcRoleEn: { fontSize: 12, color: '#666' },
  bubbleList: { padding: 16, gap: 12 },
  npcBubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, maxWidth: '85%' },
  npcBubble: {
    flex: 1,
    backgroundColor: '#F0F0F0', borderRadius: 16,
    paddingHorizontal: 14, paddingVertical: 10,
  },
  bubbleText: { fontSize: 15, lineHeight: 22 },
  speakerBtn: { paddingBottom: 2 },
  speakerIcon: { fontSize: 16, color: '#555' },
  footer: {
    paddingHorizontal: 16, paddingBottom: 32, paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#ccc',
    alignItems: 'center',
  },
});
