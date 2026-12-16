import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Text } from 'tamagui';
import { getLocations } from '@/src/data/load';

const mapLocations = getLocations().filter(l => l.onMap);

export default function MapScreen() {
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
      >
        {/* Centre dashed line — spans full scroll-content height */}
        <View style={s.centerLine} />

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
            >
              <View style={[s.iconWrap, loc.locked && s.iconWrapLocked]} accessibilityLabel={undefined}>
                <Text style={s.iconEmoji}>
                  {loc.locked ? '🔒' : (loc.emoji ?? '?')}
                </Text>
              </View>
              <Text style={s.locLabel}>
                {loc.name.de ?? loc.id}
              </Text>
            </TouchableOpacity>
          );
        })}

        {/* Terminal ??? — not tappable */}
        <View style={[s.locItem, (mapLocations.length % 2 === 0) ? s.left : s.right]}>
          <View style={s.iconWrap}>
            <Text style={[s.iconEmoji, s.dimmed]}>???</Text>
          </View>
          <Text style={[s.locLabel, s.dimmed]}>???</Text>
          <Text style={s.terminalMsg}>
            Complete train missions to unlock travel mode
          </Text>
        </View>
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
  centerLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '50%' as unknown as number,
    width: 0,
    borderLeftWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#bbb',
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
  dimmed: { opacity: 0.4 },
  terminalMsg: {
    fontSize: 10, color: '#999', textAlign: 'center',
    maxWidth: 100, marginTop: 4,
  },
});
