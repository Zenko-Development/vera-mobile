import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { errorMessage } from '@/api/client';
import type { DeviceCredentials } from '@/api/types';
import { AuthShell } from '@/components/auth-shell';
import { AppText as Text } from '@/components/app-text';
import { Button, ErrorBanner, Field, LoadingScreen, iconNames } from '@/components/vera-ui';
import { useSession } from '@/session/session-provider';
import { useVeraTheme } from '@/theme/vera-theme';

export default function SetupScreen() {
  const { ready, serverConfigured, credentials, session } = useSession();
  if (!ready) return <LoadingScreen label="Загружаем настройки…" />;
  if (session) return <Redirect href="/home" />;
  if (!serverConfigured) return <Redirect href="/server" />;
  return <SetupForm credentials={credentials} />;
}

function SetupForm({ credentials }: { credentials: DeviceCredentials | null }) {
  const { colors, dark } = useVeraTheme();
  const { width, height } = useWindowDimensions();
  const portrait = height >= width;
  const compact = width < 600;
  const { configure } = useSession();
  const [deviceId, setDeviceId] = useState(credentials?.deviceId ?? '');
  const [authSecret, setAuthSecret] = useState(credentials?.authSecret ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!deviceId.trim() || !authSecret.trim()) { setError('Заполните ID устройства и секрет.'); return; }
    setLoading(true); setError(null);
    try {
      await configure({ deviceId, authSecret });
      router.replace('/login');
    }
    catch (caught) { setError(errorMessage(caught, 'Не удалось сохранить настройки')); }
    finally { setLoading(false); }
  }

  function openScanner() {
    setError(null);
    router.push('/scan-device');
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AuthShell>
        <View style={[styles.center, portrait && styles.centerPortrait]}>
          <View style={styles.heading}>
            <Text style={[styles.title, compact && styles.titleCompact, { color: colors.text }]}>Настройка системы</Text>
            <Text style={[styles.description, { color: colors.muted }]}>Отсканируйте QR-код, выданный администратором</Text>
          </View>
          <View style={[styles.formCard, portrait && styles.formCardPortrait, { backgroundColor: dark ? 'transparent' : colors.card }]}> 
            <Button title="Сканировать QR-код" icon={iconNames.scan} onPress={openScanner} disabled={loading} />
            <View style={styles.dividerRow}>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <Text maxFontSizeMultiplier={1.1} style={[styles.dividerText, { color: colors.muted }]}>или введите вручную</Text>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
            </View>
            <Field label="ID планшета" value={deviceId} onChangeText={setDeviceId} autoCapitalize="none" autoCorrect={false} placeholder="UUID устройства" editable={!loading} />
            <Field label="Секрет планшета" value={authSecret} onChangeText={setAuthSecret} autoCapitalize="none" autoCorrect={false} secureTextEntry placeholder="Секрет подключения" editable={!loading} />
            <ErrorBanner message={error} />
            <Button title={loading ? 'Сохраняем…' : 'Сохранить вручную'} variant="secondary" onPress={() => void submit()} loading={loading} />
            {credentials ? <Pressable accessibilityRole="button" disabled={loading} onPress={() => router.replace('/login')} style={styles.linkButton}><Text style={[styles.link, { color: colors.text }]}>Вернуться ко входу</Text></Pressable> : null}
            <Pressable accessibilityRole="button" disabled={loading} onPress={() => router.push({ pathname: '/server', params: { next: 'setup' } })} style={styles.linkButton}><Text style={[styles.link, { color: colors.text }]}>Изменить адрес сервера</Text></Pressable>
          </View>
          <Text style={[styles.security, { color: colors.muted }]}>ID и секрет подключения хранятся в защищённом хранилище планшета.</Text>
        </View>
      </AuthShell>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, center: { width: '100%', minWidth: 0, maxWidth: 540, gap: 24, direction: 'ltr' }, centerPortrait: { gap: 20 }, heading: { width: '100%', minWidth: 0, gap: 9, paddingHorizontal: 20 }, title: { width: '100%', flexShrink: 1, fontSize: 34, lineHeight: 40, fontWeight: '600', textAlign: 'center' }, titleCompact: { fontSize: 30, lineHeight: 36 }, description: { width: '100%', flexShrink: 1, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  formCard: { width: '100%', minWidth: 0, borderRadius: 16, padding: 30, gap: 20 }, formCardPortrait: { padding: 24, gap: 18 }, dividerRow: { width: '100%', minWidth: 0, flexDirection: 'row', direction: 'ltr', alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 2 }, divider: { flex: 1, minWidth: 20, height: StyleSheet.hairlineWidth }, dividerText: { minWidth: 160, flexShrink: 0, paddingHorizontal: 6, fontSize: 13, lineHeight: 18, textAlign: 'center', includeFontPadding: false }, linkButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center' }, link: { flexShrink: 1, fontSize: 15, fontWeight: '500', textAlign: 'center', textDecorationLine: 'underline' }, security: { paddingHorizontal: 24, flexShrink: 1, fontSize: 13, lineHeight: 19, textAlign: 'center', opacity: 0.75 },
});
