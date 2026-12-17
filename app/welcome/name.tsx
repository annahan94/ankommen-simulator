import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { Button } from 'tamagui';
import { router } from 'expo-router';
import { useState } from 'react';
import { APP_NAME } from '../../constants/app';
import SelectPicker from '../../src/components/SelectPicker';
import { welcomeDraft } from '../../src/state/settings';

export default function ProfileScreen() {
  const [translationLanguage, setTranslationLanguage] = useState<string>(welcomeDraft.settings.translationLanguage);
  const [firstName, setFirstName] = useState(welcomeDraft.profile.firstName ?? '');

  return (
    <View style={s.container}>
      <View style={s.appBar}>
        <TouchableOpacity onPress={() => router.back()}>
          <ArrowLeft size={22} color="#1A1A1A" />
        </TouchableOpacity>
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={s.body}>
        <Text style={s.appName}>{APP_NAME}</Text>
        <Text style={s.subtext}>
          Practise everyday conversations with AI locals in your neighbourhood.
        </Text>

        <Text style={s.sectionLabel}>Translation language</Text>
        <SelectPicker
          testID="translation-language-select"
          value={translationLanguage}
          onChange={setTranslationLanguage}
          options={[
            { value: 'en', label: '🇬🇧  English' },
            { value: 'tr', label: '🇹🇷  Turkish — coming soon', disabled: true },
            { value: 'es', label: '🇪🇸  Spanish — coming soon', disabled: true },
            { value: 'ko', label: '🇰🇷  Korean — coming soon', disabled: true },
          ]}
        />

        <Text style={s.sectionLabel}>Your first name</Text>
        <TextInput
          style={s.nameInput}
          value={firstName}
          onChangeText={setFirstName}
          placeholder="Optional"
          placeholderTextColor="#bbb"
          autoCorrect={false}
          testID="first-name-input"
        />
      </ScrollView>

      <View style={s.footer}>
        <Button
          backgroundColor="#1A1A1A"
          color="#fff"
          onPress={() => {
            // Handed over in memory, never in the web address: the first name stays on the device.
            welcomeDraft.settings = { ...welcomeDraft.settings, translationLanguage: translationLanguage as 'en' };
            welcomeDraft.profile = { firstName: firstName.trim() || undefined };
            router.push('/welcome/mic');
          }}
        >
          {"Let's go"}
        </Button>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  appBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 64, backgroundColor: '#fff', zIndex: 1 },
  scroll: { flex: 1 },
  body: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
  appName: { fontSize: 26, fontWeight: '700', marginBottom: 8 },
  subtext: { fontSize: 15, color: '#555', lineHeight: 22, marginBottom: 32 },
  sectionLabel: { fontSize: 13, fontWeight: '600', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  nameInput: { borderWidth: 1, borderColor: '#eee', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, fontSize: 15, backgroundColor: '#fff' },
  footer: { paddingHorizontal: 24, paddingBottom: 48 },
});
