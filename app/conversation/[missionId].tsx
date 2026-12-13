import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Text } from 'tamagui';
import { getMissions, getLocations } from '../../src/data/load';
import type { Npc } from '../../src/data/types';
import { selectNpc } from '../../src/live/selectNpc';
import { LiveSession } from '../../src/live/session';
import { MicRecorder } from '../../src/audio/recorder.web';
import MicPermissionScreen from '../../src/components/MicPermissionScreen';
import { sharedPlayer } from '../../src/audio/sharedPlayer.web';

type Phase = 'checking' | 'permission' | 'connecting' | 'ready' | 'failed' | 'active';
type SpeakPhase = 'idle' | 'recording';

type Bubble = {
  id: string;
  speaker: 'npc' | 'learner';
  text: string;
  audioBytes?: Uint8Array[]; // NPC bubbles only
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
  const [playingBubbleId, setPlayingBubbleId] = useState<string | null>(null);
  const [learnerTranscript, setLearnerTranscript] = useState('');
  const [speakPhase, setSpeakPhase] = useState<SpeakPhase>('idle');

  // Refs
  const pendingNpcTextRef = useRef('');
  const npcAudioBytesRef = useRef<Uint8Array[]>([]);
  const learnerTranscriptRef = useRef('');
  const learnerFinalizedRef = useRef(true);
  const replayTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRef = useRef<LiveSession | null>(null);
  const openingLineRef = useRef<string>('');
  const micRef = useRef<MicRecorder | null>(null);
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
    let handedOff = false;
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
          voiceName?: string;
          openingLine?: string;
        } = await promptRes.json();
        if (!tokenData.name || !promptData.systemInstruction) throw new Error('data missing');
        if (cancelled || attempt !== connectAttempt.current) return;

        pendingNpcTextRef.current = '';
        npcAudioBytesRef.current = [];
        learnerTranscriptRef.current = '';
        learnerFinalizedRef.current = true;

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
              handedOff = true;
              sessionRef.current = session;
              openingLineRef.current = promptData.openingLine ?? '';
              setNpc(npcPick);
              setPhase('ready');
            },
            onTranscript(text) {
              if (cancelled && !handedOff) return;
              pendingNpcTextRef.current += text;
              setPendingNpcText(pendingNpcTextRef.current);
            },
            onAudioChunk(bytes) {
              if (cancelled && !handedOff) return;
              // Finalize learner bubble before first NPC audio chunk
              if (!learnerFinalizedRef.current) {
                const lText = learnerTranscriptRef.current.trim();
                learnerTranscriptRef.current = '';
                setLearnerTranscript('');
                learnerFinalizedRef.current = true;
                if (lText) {
                  setBubbles(prev => [
                    ...prev,
                    { id: `l-${Date.now()}`, speaker: 'learner', text: lText },
                  ]);
                }
              }
              sharedPlayer.queue(bytes);
              npcAudioBytesRef.current.push(bytes);
              setIsNpcPlaying(true);
            },
            onLearnerTranscript(text) {
              if (cancelled && !handedOff) return;
              learnerFinalizedRef.current = false;
              learnerTranscriptRef.current += text;
              setLearnerTranscript(learnerTranscriptRef.current);
            },
            onTurnComplete() {
              if (cancelled && !handedOff) return;
              const finalText = pendingNpcTextRef.current;
              const audioBytes = [...npcAudioBytesRef.current]; // snapshot for this bubble
              pendingNpcTextRef.current = '';
              npcAudioBytesRef.current = []; // reset accumulator for next turn
              setPendingNpcText('');
              if (finalText.trim()) {
                setBubbles(prev => [
                  ...prev,
                  { id: `n-${Date.now()}`, speaker: 'npc', text: finalText.trim(), audioBytes },
                ]);
              }
              setIsNpcPlaying(false);
              setPlayingBubbleId(null);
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
      micRef.current?.stop();
      if (replayTimeoutRef.current) clearTimeout(replayTimeoutRef.current);
    };
  }, []);

  const stopNpcAudio = useCallback(() => {
    sharedPlayer.clear();
    if (replayTimeoutRef.current) {
      clearTimeout(replayTimeoutRef.current);
      replayTimeoutRef.current = null;
    }
    setIsNpcPlaying(false);
    setPlayingBubbleId(null);
  }, []);

  const handleSpeak = useCallback(() => {
    void sharedPlayer.unlock(); // unlock AudioContext on first user gesture
    if (speakPhase === 'idle') {
      if (isNpcPlaying) {
        // Interrupt NPC audio and immediately start recording
        stopNpcAudio();
      }
      learnerTranscriptRef.current = '';
      learnerFinalizedRef.current = true;
      setLearnerTranscript('');
      const mic = new MicRecorder();
      micRef.current = mic;
      mic.start().then(() => setSpeakPhase('recording')).catch(() => {});
    } else {
      const bytes = micRef.current?.stop() ?? new Uint8Array(0);
      micRef.current = null;
      setSpeakPhase('idle');
      if (bytes.length > 0 && sessionRef.current) {
        sessionRef.current.sendAudio(bytes);
      }
    }
  }, [speakPhase, isNpcPlaying, stopNpcAudio]);

  const replayBubble = useCallback(async (bubbleId: string, audioBytes: Uint8Array[]) => {
    if (isNpcPlaying || audioBytes.length === 0) return;
    setIsNpcPlaying(true);
    setPlayingBubbleId(bubbleId);
    try {
      await sharedPlayer.unlock();
    } catch {
      // AudioContext failed to resume — reset UI and bail.
      setIsNpcPlaying(false);
      setPlayingBubbleId(null);
      return;
    }
    // Reset scheduling clock so replay audio starts from now, not from wherever
    // live NPC audio left nextStartTime (which could be seconds in the future).
    sharedPlayer.resetTime();
    const totalBytes = audioBytes.reduce((n, c) => n + c.length, 0);
    const durationMs = Math.max(500, (totalBytes / 2 / 24000) * 1000);
    console.log('[audio] replay', bubbleId, 'chunks:', audioBytes.length, 'totalBytes:', totalBytes, 'durationMs:', Math.round(durationMs));
    for (const chunk of audioBytes) {
      sharedPlayer.queue(chunk); // empty chunks are silently skipped inside queue()
    }
    replayTimeoutRef.current = setTimeout(() => {
      setIsNpcPlaying(false);
      setPlayingBubbleId(null);
    }, durationMs);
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

  if (phase === 'ready') {
    return (
      <View style={s.flex}>
        <AppBar titleDe={location.name.de ?? ''} titleEn={location.name.en ?? ''} />
        <View style={s.divider} />
        <View style={[s.flex, s.center]}>
          <Text style={s.missionDe}>{mission.title.de}</Text>
          <Text style={s.missionEn}>{mission.title.en}</Text>
          <View style={s.ctaRow}>
            <Button
              onPress={() => {
                // User gesture — unlock AudioContext before the first NPC audio arrives.
                // Without this, the opening line audio is dropped because ctx is null.
                void sharedPlayer.unlock();
                sessionRef.current?.triggerGreeting(openingLineRef.current);
                setPhase('active');
              }}
            >
              Loslegen
            </Button>
          </View>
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
                setLearnerTranscript('');
                setIsNpcPlaying(false);
                setPlayingBubbleId(null);
                setSpeakPhase('idle');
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
  const allBubbles: Bubble[] = [
    ...bubbles,
    ...(learnerTranscript
      ? [{ id: 'learner-pending', speaker: 'learner' as const, text: learnerTranscript }]
      : []),
    ...(pendingNpcText
      ? [{ id: 'npc-pending', speaker: 'npc' as const, text: pendingNpcText }]
      : []),
  ];

  const speakLabel = speakPhase === 'recording' ? '■ Send' : 'Speak';

  return (
    <View style={s.flex}>
      <AppBar
        titleDe={`${location.name.de ?? ''}: ${mission.title.de}`}
        titleEn={`${location.name.en ?? ''}: ${mission.title.en}`}
      />
      <View style={s.divider} />

      {npc && (
        <View style={s.npcBanner}>
          <Text style={s.npcRoleDe}>{npc.role.de}</Text>
          <Text style={s.npcRoleEn}>{npc.role.en}</Text>
        </View>
      )}

      <ScrollView style={s.flex} contentContainerStyle={s.bubbleList}>
        {allBubbles.map(b => {
          const isNpc = b.speaker === 'npc';
          if (isNpc) {
            // This bubble is currently playing if it matches playingBubbleId (replay),
            // or if isNpcPlaying and no replay is tracked (live Gemini audio on pending bubble)
            const isThisPlaying =
              isNpcPlaying &&
              (b.id === playingBubbleId || (playingBubbleId === null && b.id === 'npc-pending'));
            const hasAudio = !!(b.audioBytes && b.audioBytes.length > 0);
            return (
              <View key={b.id} style={s.npcBubbleRow}>
                <View style={s.npcBubble}>
                  <Text style={s.bubbleText}>{b.text}</Text>
                </View>
                <TouchableOpacity
                  onPress={
                    isThisPlaying
                      ? stopNpcAudio
                      : hasAudio
                      ? () => replayBubble(b.id, b.audioBytes!)
                      : undefined
                  }
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={s.speakerBtn}
                >
                  <Text style={s.speakerIcon}>{isThisPlaying ? '⏸' : '▶'}</Text>
                </TouchableOpacity>
              </View>
            );
          }
          return (
            <View key={b.id} style={s.learnerBubbleRow}>
              <View style={s.learnerBubble}>
                <Text style={[s.bubbleText, s.learnerBubbleText]}>{b.text}</Text>
              </View>
            </View>
          );
        })}
      </ScrollView>

      <View style={s.footer}>
        <View style={s.footerRow}>
          <Button disabled style={s.footerSideBtn}>Hint</Button>
          <TouchableOpacity style={s.speakBtn} onPress={handleSpeak}>
            <Text style={s.speakBtnText}>{speakLabel}</Text>
          </TouchableOpacity>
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
    flex: 1, backgroundColor: '#F0F0F0', borderRadius: 16,
    paddingHorizontal: 14, paddingVertical: 10,
  },
  learnerBubbleRow: { alignSelf: 'flex-end', maxWidth: '85%' },
  learnerBubble: {
    backgroundColor: '#1A1A1A', borderRadius: 16,
    paddingHorizontal: 14, paddingVertical: 10,
  },
  bubbleText: { fontSize: 15, lineHeight: 22 },
  learnerBubbleText: { color: '#fff' },
  speakerBtn: { paddingBottom: 2 },
  speakerIcon: { fontSize: 16, color: '#555' },
  footer: {
    paddingHorizontal: 16, paddingBottom: 32, paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#ccc',
  },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footerSideBtn: { flex: 1 },
  speakBtn: {
    flex: 2, backgroundColor: '#1A1A1A', borderRadius: 24,
    paddingVertical: 14, alignItems: 'center',
  },
  speakBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
