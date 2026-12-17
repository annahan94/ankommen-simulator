import { router } from 'expo-router';
import MicPermissionScreen from '../../src/components/MicPermissionScreen';
import { saveWelcome, welcomeDraft } from '../../src/state/settings';

export default function WelcomeMicScreen() {
  // Both buttons finish welcome, so it doesn't show again. Only "Agree and start" records the
  // learner's agreement (MicPermissionScreen does that); after "Not now", Start conversation
  // shows this screen again before connecting.
  function finish() {
    saveWelcome(welcomeDraft.settings, welcomeDraft.profile);
    router.replace('/(tabs)');
  }

  return (
    <MicPermissionScreen
      onGranted={finish}
      onDecline={finish}
      onBack={() => router.back()}
    />
  );
}
