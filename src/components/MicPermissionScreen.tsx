import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ArrowLeft, Mic } from 'lucide-react-native';
import { Button } from 'tamagui';
import { APP_NAME } from '../../constants/app';
import { sharedPlayer } from '../audio/sharedPlayer.web';
import { saveTermsAgreed } from '../state/settings';

type Props = {
  onGranted: () => void;
  onDecline: () => void;
  onBack?: () => void;
};

export default function MicPermissionScreen({ onGranted, onDecline, onBack }: Props) {
  async function handleAgree() {
    // Warning 10: unlock AudioContext in this user-gesture handler so NPC audio can autoplay.
    sharedPlayer.unlock();
    saveTermsAgreed(); // the app's own record that the learner agreed to the data terms
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Asking for permission opens the mic; close it again. The permission stays.
      stream.getTracks().forEach(t => t.stop());
      onGranted();
    } catch {
      // Mic blocked outright — out of scope in MVP; just call onGranted and let connecting
      // fail naturally rather than showing a custom blocked message (spec: "Add no extra message").
      onGranted();
    }
  }

  return (
    <View style={s.container}>
      {onBack && (
        <View style={s.appBar}>
          <TouchableOpacity onPress={onBack}>
            <ArrowLeft size={22} color="#1A1A1A" />
          </TouchableOpacity>
        </View>
      )}

      <View style={s.body}>
        <Mic size={36} color="#1A1A1A" style={s.micIcon} />
        <Text style={s.title}>Before we talk</Text>

        <Text style={s.para}>
          {`With your permission, ${APP_NAME} sends audio to AI services to power real-time conversations in your learning language. Provider data retention rules apply.`}
        </Text>

        <Text style={s.para}>
          {`Your learning record is stored on this device. ${APP_NAME} does not save raw audio. You can browse your saved words and conversations at any time without agreeing.`}
        </Text>

        <Text style={s.small}>By continuing, you confirm you're 18 or older.</Text>
      </View>

      <View style={s.footer}>
        <View style={s.buttonRow}>
          <Button backgroundColor="#1A1A1A" color="#fff" onPress={handleAgree}>Agree and start</Button>
        </View>
        <TouchableOpacity onPress={onDecline} style={s.declineRow}>
          <Text style={s.declineText}>Not now</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  appBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 64, backgroundColor: '#fff', zIndex: 1 },
  body: { flex: 1, paddingHorizontal: 24, paddingTop: 32 },
  micIcon: { marginBottom: 16 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 24 },
  para: { fontSize: 15, lineHeight: 22, color: '#333', marginBottom: 16 },
  small: { fontSize: 12, color: '#888', marginTop: 8 },
  footer: { paddingHorizontal: 24, paddingBottom: 48, gap: 16 },
  buttonRow: { width: '100%' },
  declineRow: { alignItems: 'center', paddingVertical: 12 },
  declineText: { fontSize: 15, color: '#666' },
});
