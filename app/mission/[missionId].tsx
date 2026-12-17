import { useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { Button, Text } from 'tamagui';
import { getMissions } from '../../src/data/load';
import VocabSheet from '../../src/components/VocabSheet';
import { sharedPlayer } from '../../src/audio/sharedPlayer.web';

const missions = getMissions();

export default function MissionBriefScreen() {
  const { missionId } = useLocalSearchParams<{ missionId: string }>();
  const [vocabOpen, setVocabOpen] = useState(false);

  const mission = missions.find(m => m.id === missionId);

  if (!mission) {
    return (
      <View style={[s.flex, s.center]}>
        <Text>Mission not found</Text>
      </View>
    );
  }

  return (
    <View style={s.flex}>
      {/* App bar */}
      <View style={s.appBar}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityLabel="Back"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ArrowLeft size={22} color="#1A1A1A" />
        </TouchableOpacity>
        <Text style={s.appBarTitle} numberOfLines={1}>
          {mission.title.en}
        </Text>
      </View>

      <View style={s.divider} />

      {/* Content area — VocabSheet overlay is contained here and cannot cover the footer */}
      <View style={s.contentArea}>
        <ScrollView style={s.flex} contentContainerStyle={s.body}>
          <Text style={s.sectionLabel}>Your mission tasks</Text>

          {mission.tasks.map((task) => (
            <View key={task.id} style={s.task}>
              <Text style={s.taskEn}>{task.text.en}</Text>
              <Text style={s.taskDe}>{task.text.de}</Text>
            </View>
          ))}
        </ScrollView>

        <VocabSheet
          open={vocabOpen}
          onOpenChange={setVocabOpen}
          vocab={mission.vocab}
        />
      </View>

      {/* Footer — outside contentArea so the drawer overlay cannot block it */}
      <View style={s.footer}>
        <View style={s.buttonRow}>
          <Button
            variant={vocabOpen ? undefined : 'outlined'}
            onPress={() => setVocabOpen(o => !o)}
          >
            Vocabulary
          </Button>
        </View>
        <View style={s.buttonRow}>
          <Button
            backgroundColor="#1A1A1A"
            color="#fff"
            onPress={() => {
              // Warning 10: unlock AudioContext in this synchronous user-gesture handler.
              sharedPlayer.unlock();
              router.push(`/conversation/${missionId}`);
            }}
          >
            Start conversation
          </Button>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#fff' },
  contentArea: { flex: 1, position: 'relative', overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  appBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 64, gap: 12, backgroundColor: '#fff', zIndex: 1 },
  appBarTitle: { flex: 1, fontSize: 18, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#ccc' },
  body: { padding: 16 },
  sectionLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1, color: '#888', marginBottom: 16 },
  task: { marginBottom: 20 },
  taskEn: { fontSize: 16, fontWeight: '600' },
  taskDe: { fontSize: 14, color: '#666', marginTop: 2 },
  footer: { paddingHorizontal: 16, paddingBottom: 32, paddingTop: 12, gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#ccc', backgroundColor: '#fff', zIndex: 10 },
  buttonRow: { width: '100%' },
});
