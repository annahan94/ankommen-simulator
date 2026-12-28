import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import 'react-native-reanimated';
import { View } from 'react-native';
import { TamaguiProvider } from 'tamagui';

import { useColorScheme } from '@/components/useColorScheme';
import config from '../tamagui.config';
import { features } from '../features';
import { isWelcomeComplete } from '../src/state/settings';

export {
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return <RootLayoutNav />;
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (__DEV__) (globalThis as any).__testRouter = router;
    // The privacy policy must open for anyone, before welcome too.
    const onPrivacy = typeof window !== 'undefined' && window.location?.pathname.startsWith('/privacy');
    if (features.welcome && !isWelcomeComplete() && !onPrivacy) {
      router.replace('/welcome');
    }
    setReady(true);
  }, []);

  if (!ready) return null;

  return (
    <TamaguiProvider config={config} defaultTheme={colorScheme === 'dark' ? 'dark' : 'light'}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        {/* Phone-width column: max 430px wide, centred on wider screens (spec: "Layout on wider screens") */}
        <View style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ flex: 1, width: '100%', maxWidth: 430 }}>
            <Stack>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
              <Stack.Screen name="dev/tamagui" options={{ headerShown: false }} />
              <Stack.Screen name="mission/[missionId]" options={{ headerShown: false }} />
              <Stack.Screen name="conversation/[missionId]" options={{ headerShown: false }} />
              <Stack.Screen name="debrief/[missionId]" options={{ headerShown: false }} />
              <Stack.Screen name="locked/[locationId]" options={{ headerShown: false }} />
              <Stack.Screen name="location/[locationId]" options={{ headerShown: false }} />
              <Stack.Screen name="welcome/index" options={{ headerShown: false }} />
              <Stack.Screen name="welcome/profile" options={{ headerShown: false }} />
              <Stack.Screen name="welcome/mic" options={{ headerShown: false }} />
              <Stack.Screen name="privacy" options={{ headerShown: false }} />
            </Stack>
          </View>
        </View>
      </ThemeProvider>
    </TamaguiProvider>
  );
}
