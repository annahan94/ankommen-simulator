import React, { useEffect, useRef } from 'react';
import { Animated, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { Task } from '../data/types';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: Task[];
  completedTaskIds: Set<string>;
};

const SHEET_HEIGHT = 320;

export default function TasksSheet({ open, onOpenChange, tasks, completedTaskIds }: Props) {
  const translateY = useRef(new Animated.Value(SHEET_HEIGHT)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: open ? 0 : SHEET_HEIGHT,
        duration: 280,
        useNativeDriver: true,
      }),
      Animated.timing(overlayOpacity, {
        toValue: open ? 0.5 : 0,
        duration: 280,
        useNativeDriver: true,
      }),
    ]).start();
  }, [open]);

  return (
    <>
      {/* Dimming overlay — covers content area only; footer sits outside the parent */}
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[StyleSheet.absoluteFill, s.overlay, { opacity: overlayOpacity }]}
      >
        <TouchableOpacity style={s.overlayTouchable} onPress={() => onOpenChange(false)} />
      </Animated.View>

      {/* Sheet panel */}
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[s.sheet, { transform: [{ translateY }] }]}
      >
        <View style={s.handleBar}>
          <View style={s.handle} />
        </View>
        <ScrollView contentContainerStyle={s.list}>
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
        </ScrollView>
      </Animated.View>
    </>
  );
}

const s = StyleSheet.create({
  overlay: { backgroundColor: '#000' },
  overlayTouchable: { flex: 1 },
  sheet: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    height: SHEET_HEIGHT,
    backgroundColor: '#fff',
    borderTopLeftRadius: 16, borderTopRightRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.12, shadowRadius: 8,
    elevation: 8,
  },
  handleBar: { alignItems: 'center', paddingTop: 8, paddingBottom: 4 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#ccc' },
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
