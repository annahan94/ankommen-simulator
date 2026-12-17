import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { Task, VocabItem } from '../data/types';
import BottomDrawer from './BottomDrawer';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: Task[];
  completedTaskIds: Set<string>;
  vocab?: VocabItem[];
};

const SHEET_HEIGHT = 320;

export default function TasksSheet({ open, onOpenChange, tasks, completedTaskIds, vocab }: Props) {
  const [activeTab, setActiveTab] = React.useState<'tasks' | 'vocab'>('tasks');

  return (
    <BottomDrawer open={open} onOpenChange={onOpenChange} height={SHEET_HEIGHT}>
      {vocab && vocab.length > 0 && (
        <View style={s.segmented}>
          <TouchableOpacity
            style={[s.segBtn, activeTab === 'tasks' && s.segBtnActive]}
            onPress={() => setActiveTab('tasks')}
          >
            <Text style={[s.segBtnText, activeTab === 'tasks' && s.segBtnTextActive]}>Mission tasks</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.segBtn, activeTab === 'vocab' && s.segBtnActive]}
            onPress={() => setActiveTab('vocab')}
          >
            <Text style={[s.segBtnText, activeTab === 'vocab' && s.segBtnTextActive]}>Vocabulary</Text>
          </TouchableOpacity>
        </View>
      )}
      <ScrollView contentContainerStyle={s.list}>
        {activeTab === 'tasks' ? (
          tasks.map((task, i) => {
            const done = completedTaskIds.has(task.id);
            return (
              <View key={task.id} style={[s.row, i < tasks.length - 1 && s.rowBorder]}>
                <View style={[s.circle, done && s.circleDone]}>
                  {done && <Text style={s.tick}>✓</Text>}
                </View>
                <View style={s.textBlock}>
                  <Text style={[s.taskEn, done && s.taskDone]}>{task.text.en ?? ''}</Text>
                  <Text style={[s.taskDe, done && s.taskDone]}>{task.text.de ?? ''}</Text>
                </View>
              </View>
            );
          })
        ) : (
          (vocab ?? []).map((item, i) => (
            <View key={i} style={[s.row, i < (vocab ?? []).length - 1 && s.rowBorder]}>
              <View style={s.textBlock}>
                <Text style={s.vocabDe}>{item.de ?? ''}</Text>
                <Text style={s.vocabEn}>{item.en ?? ''}</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </BottomDrawer>
  );
}

const s = StyleSheet.create({
  segmented: { flexDirection: 'row', marginHorizontal: 16, marginTop: 12, marginBottom: 4, borderRadius: 8, backgroundColor: '#f0f0f0', padding: 2 },
  segBtn: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: 6 },
  segBtnActive: { backgroundColor: '#fff' },
  segBtnText: { fontSize: 13, color: '#888' },
  segBtnTextActive: { color: '#1a1a1a', fontWeight: '600' },
  vocabDe: { fontSize: 15, fontWeight: '600', color: '#1a1a1a' },
  vocabEn: { fontSize: 12, color: '#888', marginTop: 2 },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 12, gap: 12 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ccc' },
  circle: {
    width: 24, height: 24, borderRadius: 12,
    borderWidth: 2, borderColor: '#333',
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0, marginTop: 2,
  },
  circleDone: { backgroundColor: '#2e7d32', borderColor: '#2e7d32' },
  tick: { color: '#fff', fontSize: 13, fontWeight: '700', lineHeight: 16 },
  textBlock: { flex: 1, gap: 2 },
  taskEn: { fontSize: 15, fontWeight: '600' },
  taskDe: { fontSize: 13, color: '#666' },
  taskDone: { color: '#999' },
});
