import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Text } from 'tamagui';
import { getMissions, getLocations } from '../../src/data/load';
import type { Npc } from '../../src/data/types';
import { selectNpc } from '../../src/live/selectNpc';
import MicPermissionScreen from '../../src/components/MicPermissionScreen';

type Phase = 'checking' | 'permission' | 'connecting' | 'failed' | 'active';

const missions = getMissions();
const locations = getLocations();

export default function ConversationScreen() {
  const { missionId } = useLocalSearchParams<{ missionId: string }>();
  const [phase, setPhase] = useState<Phase>('checking');
  const [npc, setNpc] = useState<Npc | null>(null);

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

  // --- Phase 2: fetch token and connect ---
  const connectAttempt = useRef(0);
  useEffect(() => {
    if (phase !== 'connecting') return;
    const attempt = ++connectAttempt.current;
    let cancelled = false;
    const timer = setTimeout(() => { if (!cancelled) setPhase('failed'); }, 10000);

    async function connect() {
      try {
        const npcPick = selectNpc(missionId ?? '');
        const res = await fetch('/api/live-token', { method: 'POST' });
        if (!res.ok) throw new Error('token');
        const data: { name?: string } = await res.json();
        if (!data.name) throw new Error('token');
        if (cancelled || attempt !== connectAttempt.current) return;
        clearTimeout(timer);
        setNpc(npcPick);
        setPhase('active');
      } catch {
        if (!cancelled && attempt === connectAttempt.current) {
          clearTimeout(timer);
          setPhase('failed');
        }
      }
    }
    connect();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [phase, missionId]);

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

  // Shared app bar for mission-04 and mission-05
  const LoadingAppBar = () => (
    <View style={s.appBar}>
      <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
        <Text style={s.close}>✕</Text>
      </TouchableOpacity>
      <View style={s.appBarTitles}>
        <Text style={s.appBarDe}>{location.name.de}</Text>
        <Text style={s.appBarEn}>{location.name.en}</Text>
      </View>
    </View>
  );

  if (phase === 'connecting') {
    return (
      <View style={s.flex}>
        <LoadingAppBar />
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
        <LoadingAppBar />
        <View style={s.divider} />
        <View style={[s.flex, s.center]}>
          <Text style={s.warningIcon}>⚠</Text>
          <Text style={s.failedLabel}>Connection failed</Text>
          <View style={s.buttonRow}>
            <Button onPress={() => setPhase('connecting')}>Try again</Button>
          </View>
        </View>
      </View>
    );
  }

  // phase === 'active' — conversation shell (bubbles added in step 2.5b)
  return (
    <View style={s.flex}>
      {/* App bar: bilingual mission title */}
      <View style={s.appBar}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Text style={s.close}>✕</Text>
        </TouchableOpacity>
        <View style={s.appBarTitles}>
          <Text style={s.appBarDe}>{`${location.name.de}: ${mission.title.de}`}</Text>
          <Text style={s.appBarEn}>{`${location.name.en}: ${mission.title.en}`}</Text>
        </View>
      </View>

      <View style={s.divider} />

      {/* NPC identifier row */}
      {npc && (
        <View style={s.npcRow}>
          <Text style={s.npcRoleDe}>{npc.role.de}</Text>
          <Text style={s.npcRoleEn}>{npc.role.en}</Text>
        </View>
      )}

      {/* Chat area placeholder (bubbles in 2.5b) */}
      <View style={s.flex} />
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#fff' },
  center: { alignItems: 'center', justifyContent: 'center' },
  appBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, gap: 12 },
  close: { fontSize: 18 },
  appBarTitles: { flex: 1 },
  appBarDe: { fontSize: 16, fontWeight: '600' },
  appBarEn: { fontSize: 12, color: '#666' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#ccc' },
  missionDe: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  missionEn: { fontSize: 15, color: '#666', marginTop: 4, textAlign: 'center' },
  warningIcon: { fontSize: 40, marginBottom: 16 },
  failedLabel: { fontSize: 18, fontWeight: '600', marginBottom: 24 },
  buttonRow: { width: 200 },
  npcRow: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ccc' },
  npcRoleDe: { fontSize: 14, fontWeight: '600' },
  npcRoleEn: { fontSize: 12, color: '#666' },
});
