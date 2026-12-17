import { router } from 'expo-router';
import MicPermissionScreen from '../../src/components/MicPermissionScreen';

export default function WelcomeMicScreen() {
  return (
    <MicPermissionScreen
      onGranted={() => router.replace('/(tabs)')}
      onDecline={() => router.replace('/(tabs)')}
    />
  );
}
