import { router, useNavigation } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { APP_NAME } from '../constants/app';
import { features } from '../features';
import { isWelcomeComplete } from '../src/state/settings';

// Text approved by Anna, 28 Dec 2026. Not legally reviewed. Check each statement against the
// code when data handling changes, and update LAST_UPDATED.
const OPERATOR = {
  name: 'Anna Han',
  street: 'Bergmannstr. 97',
  city: '10961 Berlin, Germany',
  email: 'annahan94@gmail.com',
};
const LAST_UPDATED = '29 December 2026';

type Section = { title: string; paragraphs: string[]; links?: { label: string; url: string }[] };

const SECTIONS: Section[] = [
  {
    title: 'Who runs this app',
    paragraphs: [
      `${OPERATOR.name}\n${OPERATOR.street}\n${OPERATOR.city}\nEmail: ${OPERATOR.email}`,
      'I run this app and I am responsible for your data under the GDPR (the EU data protection law).',
    ],
  },
  {
    title: 'When you talk',
    paragraphs: [
      'The app records only between your two taps on Speak. When you tap to send, the recording goes straight from your browser to Gemini, Google’s AI. It does not pass through this app’s server. Google turns it into text and replies. The same goes for anything you type to correct a line.',
      'The app’s server gets a one-time pass from Google so that your browser can connect.',
      'Some text also goes to Google through the app’s server: the conversation so far, to tick off your tasks, suggest what to say and write your feedback. So do lines you ask to have translated or read aloud.',
      'The app never stores your recorded voice and never plays it back. When you hear one of your own sentences later, a computer voice is reading the text.',
      'You are talking to an AI. Please don’t share sensitive details, such as information about your health or immigration status.',
    ],
  },
  {
    title: 'What Google does with it',
    paragraphs: [
      'I use Google’s paid service, so Google does not use what you send, or the replies, to improve its products.',
      'Google keeps what you send and the replies for 55 days to detect misuse and to meet legal duties. If something is flagged, authorised Google staff may look at it. Google may also cache it for up to 24 hours to run the service faster.',
      'So that a dropped conversation can pick up again, Google keeps every conversation, including your voice, for up to 24 hours, whether or not it drops.',
      'Google may process this data outside the EU, including in the United States. Google LLC is certified under the EU-US Data Privacy Framework.',
    ],
    links: [
      { label: 'Google’s Gemini API terms', url: 'https://ai.google.dev/gemini-api/terms' },
      { label: 'How Google checks for misuse', url: 'https://ai.google.dev/gemini-api/docs/usage-policies' },
    ],
  },
  {
    title: 'What stays in your browser',
    paragraphs: [
      'Your language and city choices, your first name if you typed one, and whether you have finished the welcome screens and agreed on the microphone screen. These stay until you clear this site’s data. Your first name is not sent anywhere.',
      'When you tap Finish, the conversation text is held in the browser tab so your feedback can be written. It is removed once the feedback appears, or when you close the tab.',
      'Your progress and past conversations are not saved. The app has no adverts and no analytics or tracking tools.',
    ],
  },
  {
    title: 'Server logs and ratings',
    paragraphs: [
      'The app is hosted by Vercel, a US company. Like any web host, Vercel receives technical details when you use the app: your IP address, your browser type, the time, and what was requested, including which mission you opened. Vercel is certified under the EU-US Data Privacy Framework.',
      'The app’s own logs note when a request to Google fails. They do not record what you said.',
      'If you rate a conversation with thumbs up or down, the rating, the mission and the time are logged. Your name is not attached.',
    ],
    links: [{ label: 'Vercel’s privacy notice', url: 'https://vercel.com/legal/privacy-notice' }],
  },
  {
    title: 'Why this is allowed',
    paragraphs: [
      'Sending your voice and conversation to Google: your consent, which you give with “Agree and start” (Article 6(1)(a) GDPR).',
      'Server logs and ratings: my legitimate interest in keeping the app working and safe, and in knowing whether conversations are useful (Article 6(1)(f) GDPR).',
      'Saving your choices in your browser: needed to provide the app you asked for (Section 25(2) TDDDG).',
      'You don’t have to give any of this. Without the microphone and your agreement you can’t hold a conversation. Your first name is optional.',
    ],
  },
  {
    title: 'Your rights',
    paragraphs: [
      'You can ask to see your data, have it corrected or deleted, limit how it is used, or receive a copy. You can object to use based on legitimate interest. I usually can’t tell which log entries are yours.',
      'You can withdraw your consent at any time: stop having conversations and clear this site’s data in your browser. What happened before stays lawful.',
      'You can complain to a data protection authority. In Berlin this is the Berliner Beauftragte für Datenschutz und Informationsfreiheit, Alt-Moabit 59-61, 10555 Berlin, mailbox@datenschutz-berlin.de.',
    ],
  },
  {
    title: 'Age',
    paragraphs: ['You must be 18 or older to use this app.'],
  },
];

export default function PrivacyScreen() {
  const navigation = useNavigation();

  // Back returns to the screen underneath. Opened by its own address, that is the map, so a
  // visitor who hasn't finished welcome goes there instead of skipping it.
  function goBack() {
    const routes = navigation.getState()?.routes ?? [];
    const previous = routes[routes.length - 2]?.name;
    if (features.welcome && !isWelcomeComplete() && previous !== 'welcome/mic') router.replace('/welcome');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <View style={s.container}>
      <View style={s.appBar}>
        <TouchableOpacity onPress={goBack} accessibilityLabel="Back" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <ArrowLeft size={22} color="#1A1A1A" />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={s.body}>
        <Text style={s.title} accessibilityRole="header">Privacy policy</Text>
        <Text style={s.small}>Last updated: {LAST_UPDATED}</Text>
        <Text style={s.para}>
          {`This page explains what happens to your information when you use ${APP_NAME}.`}
        </Text>
        {SECTIONS.map(section => (
          <View key={section.title}>
            <Text style={s.heading} accessibilityRole="header">{section.title}</Text>
            {section.paragraphs.map(p => <Text key={p} style={s.para}>{p}</Text>)}
            {section.links?.map(link => (
              <Text key={link.url} style={s.link} accessibilityRole="link" onPress={() => Linking.openURL(link.url)}>
                {link.label}
              </Text>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, width: '100%', backgroundColor: '#fff' },
  appBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 64 },
  body: { paddingHorizontal: 24, paddingBottom: 48 },
  title: { fontSize: 24, fontWeight: '700', color: '#1A1A1A', marginBottom: 8 },
  heading: { fontSize: 17, fontWeight: '700', color: '#1A1A1A', marginTop: 16, marginBottom: 12 },
  para: { fontSize: 15, lineHeight: 22, color: '#333', marginBottom: 12 },
  small: { fontSize: 12, color: '#888', marginBottom: 16 },
  link: { fontSize: 15, lineHeight: 22, color: '#333', textDecorationLine: 'underline', marginBottom: 12 },
});
