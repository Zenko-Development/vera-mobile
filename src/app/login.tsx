import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ApiError, errorMessage } from '@/api/client';
import type { DeviceCredentials } from '@/api/types';
import { AuthShell } from '@/components/auth-shell';
import { AppText as Text } from '@/components/app-text';
import { Button, ErrorBanner, Field, LoadingScreen } from '@/components/vera-ui';
import { useSession } from '@/session/session-provider';
import { palette, useVeraTheme } from '@/theme/vera-theme';

export default function LoginScreen() {
  const { ready, serverConfigured, credentials, session } = useSession();
  if (!ready) return <LoadingScreen label="Восстанавливаем настройки…" />;
  if (session) return <Redirect href="/home" />;
  if (!serverConfigured) return <Redirect href="/server" />;
  if (!credentials) return <Redirect href="/setup" />;
  return <LoginForm credentials={credentials} />;
}

function LoginForm({ credentials }: { credentials: DeviceCredentials }) {
  const { colors, dark } = useVeraTheme();
  const { width, height } = useWindowDimensions();
  const portrait = height >= width;
  const compact = width < 600;
  const { login } = useSession();
  const [carNumber, setCarNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openShift() {
    if (!carNumber.trim()) return setError('Введите номер машины.');
    setLoading(true); setError(null);
    try {
      await login(carNumber);
      router.replace('/home');
    }
    catch (caught) {
      setError(caught instanceof ApiError && caught.status === 409
        ? 'На сервере уже открыта смена для этого планшета или машина занята. Если это смена, потерянная до исправления web-хранилища, её нужно один раз завершить или отозвать на сервере.'
        : errorMessage(caught, 'Не удалось открыть смену'));
    }
    finally { setLoading(false); }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AuthShell scroll={false}>
        <View style={[styles.center, portrait && styles.centerPortrait]}>
          <View style={styles.heading}>
            <Text style={[styles.title, compact && styles.titleCompact, { color: colors.text }]}>Вход в систему</Text>
            <Text style={[styles.description, { color: colors.muted }]}>Введите номер машины для открытия смены</Text>
          </View>
          <View style={[styles.formCard, portrait && styles.formCardPortrait, { backgroundColor: dark ? 'transparent' : colors.card }]}> 
            <Field label="Номер машины" hint="Например, A123BC77" value={carNumber} onChangeText={(value) => setCarNumber(value.toUpperCase())} autoCapitalize="characters" autoCorrect={false} placeholder="A123BC77" returnKeyType="go" onSubmitEditing={() => void openShift()} editable={!loading} />
            <ErrorBanner message={error} />
            <Button title={loading ? 'Открываем смену…' : 'Открыть смену'} onPress={() => void openShift()} loading={loading} />
            <Pressable accessibilityRole="button" disabled={loading} onPress={() => router.push('/setup')} style={styles.linkButton}><Text style={[styles.link, { color: colors.text }]}>Настройки системы</Text></Pressable>
          </View>
          <Text selectable style={[styles.device, { color: colors.muted }]}>Устройство: {credentials.deviceId}</Text>
        </View>
      </AuthShell>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, center: { width: '100%', minWidth: 0, maxWidth: 480, gap: 24, direction: 'ltr' }, centerPortrait: { gap: 20 }, heading: { width: '100%', minWidth: 0, gap: 9, paddingHorizontal: 20 }, title: { width: '100%', flexShrink: 1, fontSize: 34, lineHeight: 40, fontWeight: '600', textAlign: 'center' }, titleCompact: { fontSize: 30, lineHeight: 36 }, description: { width: '100%', flexShrink: 1, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  formCard: { width: '100%', minWidth: 0, borderRadius: 16, padding: 30, gap: 24 }, formCardPortrait: { padding: 24, gap: 20 }, linkButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center' }, link: { flexShrink: 1, fontSize: 15, fontWeight: '500', textAlign: 'center', textDecorationLine: 'underline', textDecorationColor: palette.primaryStrong }, device: { width: '100%', paddingHorizontal: 20, fontSize: 13, textAlign: 'center', opacity: 0.7 },
});
