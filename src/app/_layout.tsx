import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { FeedbackProvider } from '@/components/feedback-overlay';
import { SessionProvider } from '@/session/session-provider';
import '@/services/location-task';
import { useVeraTheme, VeraThemeProvider } from '@/theme/vera-theme';

void SplashScreen.preventAutoHideAsync();

function AppNavigator() {
  const { dark } = useVeraTheme();

  return (
    <ThemeProvider value={dark ? DarkTheme : DefaultTheme}>
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="server" />
        <Stack.Screen name="setup" />
        <Stack.Screen name="scan-device" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="login" />
        <Stack.Screen name="home" />
        <Stack.Screen name="checklists" />
        <Stack.Screen name="checklist/[runId]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="destination" />
        <Stack.Screen name="map" />
        <Stack.Screen name="settings" />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <VeraThemeProvider>
        <FeedbackProvider>
          <SessionProvider>
            <AppNavigator />
          </SessionProvider>
        </FeedbackProvider>
      </VeraThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, direction: 'ltr' },
});
