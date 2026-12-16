import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { Task, VocabItem } from '../data/types';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: Task[];
  completedTaskIds: Set<string>;
  vocab?: VocabItem[];
  containerHeight: number;
};

const SHEET_HEIGHT = 320;

export default function TasksSheet({ open, onOpenChange, tasks, completedTaskIds, vocab, containerHeight }: Props) {
  const translateY = useRef(new Animated.Value(99999)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const [activeTab, setActiveTab] = useState<'tasks' | 'vocab'>('tasks');

  const currentY = useRef(99999);
  const startY = useRef(99999);
  const containerHeightRef = useRef(containerHeight);
  const openRef = useRef(open);

  // Keep refs current so PanResponder (created once) always reads the latest values.
  useEffect(() => { containerHeightRef.current = containerHeight; });
  useEffect(() => { openRef.current = open; });

  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      startY.current = currentY.current;
    },
    onPanResponderMove: (_, { dy }) => {
      translateY.setValue(Math.max(0, startY.current + dy));
    },
    onPanResponderRelease: (_, { dy, vy }) => {
      const ch = containerHeightRef.current;
      const partialY = ch - SHEET_HEIGHT;
      const finalY = Math.max(0, startY.current + dy);
      let target: number;
      if (vy < -0.5 || finalY < partialY / 2) {
        target = 0;
      } else if (vy > 0.5 || finalY > partialY + SHEET_HEIGHT / 2) {
        target = ch;
      } else {
        target = partialY;
      }
      currentY.current = target;
      Animated.spring(translateY, { toValue: target, useNativeDriver: true, bounciness: 0 }).start();
      if (target === ch) onOpenChange(false);
    },
  })).current;

  // Snap to the correct position when containerHeight changes (e.g. layout recalculation).
  // Must respect open state — always snapping to closed caused the sheet to collapse on
  // any re-render that produced a fractional layout delta while the sheet was open.
  useEffect(() => {
    if (containerHeight === 0) return;
    const target = openRef.current ? containerHeight - SHEET_HEIGHT : containerHeight;
    translateY.setValue(target);
    currentY.current = target;
  }, [containerHeight]);

  // Animate open/close only.
  useEffect(() => {
    if (containerHeight === 0) return;
    const target = open ? containerHeight - SHEET_HEIGHT : containerHeight;
    currentY.current = target;
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: target,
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
        style={[s.sheet, { height: containerHeight, transform: [{ translateY }] }]}
      >
        <View style={s.handleBar} {...panResponder.panHandlers}>
          <View style={s.handle} />
        </View>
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
    backgroundColor: '#fff',
    borderTopLeftRadius: 16, borderTopRightRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.12, shadowRadius: 8,
    elevation: 8,
  },
  handleBar: { alignItems: 'center', paddingTop: 8, paddingBottom: 4 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#ccc' },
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
