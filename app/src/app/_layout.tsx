import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold, useFonts } from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '../api/auth';
import { PhoneFrame } from '../components/frame';
import { C } from '../theme';

const noopSubscribe = () => () => {};

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  // The web export is prerendered without a window or a clock: render the app only after
  // mounting in the browser so the static HTML and the first client render agree.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => Platform.OS !== 'web');
  if (!mounted) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider style={{ backgroundColor: C.bg }}>
      <StatusBar style="light" />
      <AuthProvider>
        <PhoneFrame>
          {fontsLoaded ? (
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'slide_from_right' }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="workout" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
              <Stack.Screen name="program" />
              <Stack.Screen name="coach" />
              <Stack.Screen name="history" />
              <Stack.Screen name="login" options={{ animation: 'fade' }} />
            </Stack>
          ) : (
            <View style={{ flex: 1, backgroundColor: C.bg }} />
          )}
        </PhoneFrame>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
