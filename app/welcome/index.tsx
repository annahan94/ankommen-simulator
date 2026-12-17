import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from 'tamagui';
import { router } from 'expo-router';
import { useState } from 'react';
import { APP_NAME } from '../../constants/app';
import SelectPicker from '../../src/components/SelectPicker';

export default function WelcomeScreen() {
  const [learningLanguage, setLearningLanguage] = useState('de');
  const [city, setCity] = useState('berlin');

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
          options={[
            { value: 'berlin', label: '🐻  Berlin' },
            { value: 'hamburg', label: '⚓  Hamburg — coming soon', disabled: true },
            { value: 'munich', label: '🍺  Munich — coming soon', disabled: true },
            { value: 'rest', label: '🇩🇪  Rest of Germany — coming soon', disabled: true },
          ]}
        />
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
  appBar: { height: 64 },
  body: { paddingHorizontal: 24, paddingTop: 32, paddingBottom: 16 },
  appName: { fontSize: 26, fontWeight: '700', marginBottom: 8 },
  subtext: { fontSize: 15, color: '#555', lineHeight: 22, marginBottom: 32 },
  sectionLabel: { fontSize: 13, fontWeight: '600', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  footer: { paddingHorizontal: 24, paddingBottom: 48 },
});
