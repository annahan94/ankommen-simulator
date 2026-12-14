import { Sheet, Text } from 'tamagui';
import { View, StyleSheet } from 'react-native';
import type { Task } from '../data/types';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: Task[];
  completedTaskIds: Set<string>;
};

export default function TasksSheet({ open, onOpenChange, tasks, completedTaskIds }: Props) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      snapPoints={[70]}
      dismissOnSnapToBottom
    >
      <Sheet.Overlay />
      <Sheet.Handle />
      <Sheet.Container>
        <Sheet.ScrollView>
          <View style={s.container}>
            <Text style={s.title}>Mission tasks</Text>
            {tasks.map((task, i) => {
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
            })}
          </View>
        </Sheet.ScrollView>
      </Sheet.Container>
    </Sheet>
  );
}

const s = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  title: { fontSize: 17, fontWeight: '600', marginBottom: 16 },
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
