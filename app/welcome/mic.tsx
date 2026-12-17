import { router, useLocalSearchParams } from 'expo-router';
import MicPermissionScreen from '../../src/components/MicPermissionScreen';
import { defaultSettings, saveWelcome } from '../../src/state/settings';

export default function WelcomeMicScreen() {
  const { firstName } = useLocalSearchParams<{ firstName?: string }>();

  function handleGranted() {
    saveWelcome(defaultSettings, { firstName: firstName || undefined });
    router.replace('/(tabs)');
  }

  return (
    <MicPermissionScreen
      onGranted={handleGranted}
      onDecline={() => router.replace('/(tabs)')}
      onBack={() => router.back()}
    />
  );
}
