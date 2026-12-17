import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { Text } from 'tamagui';
import { getLocations, getMissions } from '@/src/data/load';
import { defaultSettings, getText } from '@/src/state/settings';

const locations = getLocations();
const missions = getMissions();

export default function LocationScreen() {
  const { locationId } = useLocalSearchParams<{ locationId: string }>();
  const loc = locations.find(l => l.id === locationId);
  const locationMissions = missions.filter(m => m.locationId === locationId);

  if (!loc) {
    return (
      <View style={[s.flex, s.center]}>
        <Text>Location not found</Text>
      </View>
    );
  }

  const learningName = getText(loc.name, defaultSettings, 'learning');
  const titleDe = loc.article ? `${loc.article} ${learningName}` : learningName;
  const titleEn = getText(loc.name, defaultSettings, 'translation');

  return (
    <View style={s.flex}>
      <View style={s.appBar}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityLabel="Back"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ArrowLeft size={22} color="#1A1A1A" />
        </TouchableOpacity>
        <View style={s.appBarTitles}>
          <Text style={s.appBarTitle} numberOfLines={1}>{titleDe}</Text>
          <Text style={s.appBarSubtitle} numberOfLines={1}>{titleEn}</Text>
        </View>
        {/* Spacer to balance back arrow */}
        <View style={s.appBarSpacer} />
      </View>

      <View style={s.divider} />

      <ScrollView style={s.flex} contentContainerStyle={s.body}>
        <Text style={s.chooseLabel}>Choose a mission</Text>

        <View style={s.list}>
          {locationMissions.map(mission => (
            <TouchableOpacity
              key={mission.id}
              testID="mission-list-item"
              accessibilityLabel={getText(mission.title, defaultSettings, 'translation') || mission.id}
              style={s.listItem}
              onPress={() => router.push(`/mission/${mission.id}`)}
            >
              <Text style={s.missionEmoji}>{mission.emoji}</Text>
              <Text style={s.missionTitle} numberOfLines={2}>
                {getText(mission.title, defaultSettings, 'translation') || mission.id}
              </Text>
              <Text style={s.chevron}>›</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#fff' },
  center: { alignItems: 'center', justifyContent: 'center' },
  appBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, height: 64,
    backgroundColor: '#fff', zIndex: 1,
  },
  appBarTitles: { flex: 1, alignItems: 'center' },
  appBarTitle: { fontSize: 18, fontWeight: '600' },
  appBarSubtitle: { fontSize: 11, color: '#888', marginTop: 2 },
  appBarSpacer: { width: 28 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#ccc' },
  body: { padding: 16 },
  chooseLabel: { fontSize: 15, color: '#333', marginBottom: 12 },
  list: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e5e5',
  },
  listItem: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 14, gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e5e5',
  },
  missionEmoji: { fontSize: 20, width: 28, textAlign: 'center' },
  missionTitle: { flex: 1, fontSize: 15, color: '#333' },
  chevron: { fontSize: 22, color: '#bbb' },
});
