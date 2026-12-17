import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Lock } from 'lucide-react-native';
import { Text } from 'tamagui';
import { getLocations } from '@/src/data/load';
import { features } from '@/features';

const locations = getLocations();

export default function LockedScreen() {
  const { locationId } = useLocalSearchParams<{ locationId: string }>();
  const loc = locations.find(l => l.id === locationId);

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
        <Text style={s.appBarTitle} numberOfLines={1}>
          {loc?.name.de ?? ''}
        </Text>
      </View>
      <View style={s.divider} />

      <View style={s.body}>
        {loc?.emoji
          ? <Text style={s.emoji}>{loc.emoji}</Text>
          : <Lock size={48} color="#999" />
        }
        <Text style={s.heading}>Under construction</Text>
        <Text style={s.subtext}>
          Complete more missions at the Café to unlock this location.
        </Text>
        {features.remindMe && (
          <TouchableOpacity style={s.remindBtn}>
            <Text style={s.remindText}>Remind me when it opens</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#fff' },
  appBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, height: 64, gap: 12,
    backgroundColor: '#fff', zIndex: 1,
  },
  appBarTitle: { flex: 1, fontSize: 18, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#ccc' },
  body: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    padding: 32, gap: 16,
  },
  emoji: { fontSize: 48 },
  heading: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  subtext: { fontSize: 15, color: '#666', textAlign: 'center' },
  remindBtn: {
    marginTop: 8, paddingVertical: 12, paddingHorizontal: 24,
    borderWidth: 1, borderColor: '#ccc', borderRadius: 8,
  },
  remindText: { fontSize: 15, color: '#333' },
});
