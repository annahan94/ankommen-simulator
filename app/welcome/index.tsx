import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from 'tamagui';
import { router } from 'expo-router';
import { useState } from 'react';
import { APP_NAME } from '../../constants/app';
import SelectPicker from '../../src/components/SelectPicker';
import { getCities } from '../../src/data/load';
import { getText, welcomeDraft } from '../../src/state/settings';
import type { CityId } from '../../src/data/types';

// The catalogue has no symbol column, so each city's symbol lives here, matched by city_id.
const CITY_SYMBOLS: Record<string, string> = {
  berlin: '🐻',
  hamburg: '⚓',
  munich: '🍺',
  'rest-of-germany': '🇩🇪',
};

export default function WelcomeScreen() {
  const [learningLanguage, setLearningLanguage] = useState<string>(welcomeDraft.settings.learningLanguage);
  const [city, setCity] = useState<string>(welcomeDraft.settings.cityId);
  // City options come from the catalogue's Cities tab: MVP rows selectable, later rows "coming soon".
  const cityOptions = getCities().map(c => {
    const name = `${CITY_SYMBOLS[c.id] ?? ''}  ${getText(c.name, welcomeDraft.settings, 'translation')}`;
    const later = c.version !== 'MVP';
    return { value: c.id, label: later ? `${name} — coming soon` : name, disabled: later };
  });

  return (
    <View style={s.container}>
      <View style={s.appBar} />
      <ScrollView style={s.scroll} contentContainerStyle={s.body}>
        <Text style={s.appName}>{APP_NAME}</Text>
        <Text style={s.subtext}>
          Practise everyday conversations with AI locals in your neighbourhood.
        </Text>

        <Text style={s.sectionLabel}>Learning language</Text>
        <SelectPicker
          testID="learning-language-select"
          value={learningLanguage}
          onChange={setLearningLanguage}
          options={[
            { value: 'de', label: '🇩🇪  German' },
            { value: 'pl', label: '🇵🇱  Polish — coming soon', disabled: true },
            { value: 'ko', label: '🇰🇷  Korean — coming soon', disabled: true },
            { value: 'ja', label: '🇯🇵  Japanese — coming soon', disabled: true },
          ]}
        />

        <Text style={s.sectionLabel}>City</Text>
        <SelectPicker
          testID="city-select"
          value={city}
          onChange={setCity}
          options={cityOptions}
        />
      </ScrollView>

      <View style={s.footer}>
        <Button backgroundColor="#1A1A1A" color="#fff" onPress={() => {
          welcomeDraft.settings = { ...welcomeDraft.settings, learningLanguage: learningLanguage as 'de', cityId: city as CityId };
          router.push('/welcome/name');
        }}>
          Continue
        </Button>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  scroll: { flex: 1 },
  appBar: { height: 64 },
  body: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
  appName: { fontSize: 26, fontWeight: '700', marginBottom: 8 },
  subtext: { fontSize: 15, color: '#555', lineHeight: 22, marginBottom: 32 },
  sectionLabel: { fontSize: 13, fontWeight: '600', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  footer: { paddingHorizontal: 24, paddingBottom: 48 },
});
