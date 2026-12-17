import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from 'tamagui';
import { router } from 'expo-router';
import { APP_NAME } from '../../constants/app';

type LanguageOption = { flag: string; label: string; available: boolean };
type CityOption = { symbol: string; label: string; available: boolean };

const LEARNING_LANGUAGES: LanguageOption[] = [
  { flag: '🇩🇪', label: 'German', available: true },
  { flag: '🇵🇱', label: 'Polish', available: false },
  { flag: '🇰🇷', label: 'Korean', available: false },
  { flag: '🇯🇵', label: 'Japanese', available: false },
];

const CITIES: CityOption[] = [
  { symbol: '🐻', label: 'Berlin', available: true },
  { symbol: '⚓', label: 'Hamburg', available: false },
  { symbol: '🍺', label: 'Munich', available: false },
  { symbol: '🇩🇪', label: 'Rest of Germany', available: false },
];

export default function WelcomeScreen() {
  return (
    <View style={s.container}>
      <ScrollView style={s.scroll} contentContainerStyle={s.body}>
        <Text style={s.appName}>{APP_NAME}</Text>
        <Text style={s.subtext}>
          Practise everyday conversations with AI locals in your neighbourhood.
        </Text>

        <Text style={s.sectionLabel}>Learning language</Text>
        <View style={s.optionList} testID="learning-language-options">
          {LEARNING_LANGUAGES.map(opt => (
            <View key={opt.label} style={[s.optionRow, !opt.available && s.optionRowDimmed]}>
              <View style={s.flagCircle}>
                <Text style={s.flagText}>{opt.flag}</Text>
              </View>
              <Text style={[s.optionLabel, !opt.available && s.optionLabelDimmed]}>
                {opt.label}
              </Text>
              {opt.available && <Text style={s.checkmark}>✓</Text>}
              {!opt.available && (
                <View style={s.comingSoonBadge}>
                  <Text style={s.comingSoonText}>coming soon</Text>
                </View>
              )}
            </View>
          ))}
        </View>

        <Text style={s.sectionLabel}>City</Text>
        <View style={s.optionList} testID="city-options">
          {CITIES.map(opt => (
            <View key={opt.label} style={[s.optionRow, !opt.available && s.optionRowDimmed]}>
              <View style={s.flagCircle}>
                <Text style={s.flagText}>{opt.symbol}</Text>
              </View>
              <Text style={[s.optionLabel, !opt.available && s.optionLabelDimmed]}>
                {opt.label}
              </Text>
              {opt.available && <Text style={s.checkmark}>✓</Text>}
              {!opt.available && (
                <View style={s.comingSoonBadge}>
                  <Text style={s.comingSoonText}>coming soon</Text>
                </View>
              )}
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={s.footer}>
        <Button backgroundColor="#1A1A1A" color="#fff" onPress={() => router.push('/welcome/name')}>
          Continue
        </Button>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  scroll: { flex: 1 },
  body: { paddingHorizontal: 24, paddingTop: 48, paddingBottom: 16 },
  appName: { fontSize: 26, fontWeight: '700', marginBottom: 8 },
  subtext: { fontSize: 15, color: '#555', lineHeight: 22, marginBottom: 32 },
  sectionLabel: { fontSize: 13, fontWeight: '600', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  optionList: { borderWidth: 1, borderColor: '#eee', borderRadius: 12, overflow: 'hidden', marginBottom: 24 },
  optionRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#eee', backgroundColor: '#fff' },
  optionRowDimmed: { backgroundColor: '#fafafa' },
  flagCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#f0f0f0', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  flagText: { fontSize: 18 },
  optionLabel: { flex: 1, fontSize: 15, fontWeight: '500' },
  optionLabelDimmed: { color: '#bbb' },
  checkmark: { fontSize: 16, color: '#1A1A1A', fontWeight: '700' },
  comingSoonBadge: { backgroundColor: '#f0f0f0', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  comingSoonText: { fontSize: 11, color: '#999' },
  footer: { paddingHorizontal: 24, paddingBottom: 48 },
});
