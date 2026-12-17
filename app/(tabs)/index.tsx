import React, { useCallback, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { Text } from 'tamagui';
import { getLocations } from '@/src/data/load';
import SvgPath from '@/src/components/SvgPath';

const mapLocations = getLocations().filter(l => l.onMap);

type ItemFrame = { x: number; y: number; width: number; height: number };

export default function MapScreen() {
  const [contentSize, setContentSize] = useState({ width: 0, height: 0 });
  const itemLayouts = useRef<Record<string, ItemFrame>>({});
  const [layoutVersion, setLayoutVersion] = useState(0);

  const onItemLayout = useCallback((id: string) => (e: LayoutChangeEvent) => {
    const { x, y, width, height } = e.nativeEvent.layout;
    itemLayouts.current[id] = { x, y, width, height };
    setLayoutVersion(v => v + 1);
  }, []);

  const snakePath = useMemo(() => {
    const { width, height } = contentSize;
    if (width === 0 || height === 0) return null;
    if (mapLocations.some(l => !itemLayouts.current[l.id])) return null;

    const iconHalf = 24; // icon is 48px square, half = 24px
    const r = 14;       // corner radius for the single bend

    const points = mapLocations.map((loc, i) => {
      const f = itemLayouts.current[loc.id]!;
      const cx = f.x + f.width / 2;
      return {
        x: cx,
        topY: f.y,          // top edge of icon box
        centerY: f.y + 24,  // vertical centre of icon
        exitX: i % 2 === 0 ? cx + iconHalf : cx - iconHalf,
        isLeft: i % 2 === 0,
      };
    });

    // Start from the side of the first icon (at centre height)
    let d = `M ${points[0].exitX} ${points[0].centerY}`;

    for (let i = 0; i < points.length - 1; i++) {
      const curr = points[i];
      const next = points[i + 1];

      // ONE bend: go horizontal to next icon's x, curve 90°, drop vertically to its top
      const bendX = curr.isLeft ? next.x - r : next.x + r;
      d += ` L ${bendX} ${curr.centerY}`;
      d += ` Q ${next.x} ${curr.centerY} ${next.x} ${curr.centerY + r}`;
      d += ` L ${next.x} ${next.topY}`;

      // For non-last icons: drop to centre, exit from the other side
      if (i < points.length - 2) {
        d += ` L ${next.x} ${next.centerY}`;
        d += ` L ${next.exitX} ${next.centerY}`;
      }
    }

    return { d, width, height };
  }, [contentSize, layoutVersion]);

  return (
    <View style={s.flex}>
      <View style={s.appBar}>
        <Text style={s.appBarTitle}>Dein Kiez in Berlin</Text>
        <Text style={s.appBarSubtitle}>Your neighbourhood in Berlin</Text>
      </View>
      <View style={s.divider} />

      <ScrollView
        style={s.flex}
        contentContainerStyle={s.track}
        onContentSizeChange={(w, h) => setContentSize({ width: w, height: h })}
      >
        {snakePath && (
          <SvgPath d={snakePath.d} width={snakePath.width} height={snakePath.height} />
        )}

        {mapLocations.map((loc, i) => {
          const isLeft = i % 2 === 0;
          const onPress = loc.locked
            ? () => router.push(`/locked/${loc.id}`)
            : () => router.push(`/location/${loc.id}`);

          return (
            <TouchableOpacity
              key={loc.id}
              testID={loc.locked ? 'map-location-locked' : 'map-location-unlocked'}
              accessibilityLabel={`${loc.name.de ?? loc.id}${loc.locked ? ', locked' : ''}`}
              style={[s.locItem, isLeft ? s.left : s.right]}
              onPress={onPress}
              onLayout={onItemLayout(loc.id)}
            >
              <View style={[s.iconWrap, loc.locked && s.iconWrapLocked]} accessibilityLabel={undefined}>
                {loc.locked
                  ? <Lock size={22} color="#999" />
                  : <Text style={s.iconEmoji}>{loc.emoji ?? '?'}</Text>
                }
              </View>
              <Text style={s.locLabel}>
                {loc.name.de ?? loc.id}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#fff' },
  appBar: {
    paddingHorizontal: 16, height: 64, justifyContent: 'center', alignItems: 'center',
    backgroundColor: '#fff', zIndex: 1,
  },
  appBarTitle: { fontSize: 18, fontWeight: '600' },
  appBarSubtitle: { fontSize: 11, color: '#888', marginTop: 2 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#ccc' },
  track: {
    position: 'relative',
    paddingVertical: 24,
    paddingBottom: 48,
  },
  locItem: { marginVertical: 10, alignItems: 'center' },
  left: { alignSelf: 'flex-start', marginLeft: 24 },
  right: { alignSelf: 'flex-end', marginRight: 24 },
  iconWrap: {
    width: 48, height: 48, borderRadius: 12,
    borderWidth: 2, borderColor: '#333',
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#fff',
  },
  iconWrapLocked: { borderColor: '#ccc' },
  iconEmoji: { fontSize: 22 },
  locLabel: { fontSize: 12, fontWeight: '500', marginTop: 4, textAlign: 'center' },
});
