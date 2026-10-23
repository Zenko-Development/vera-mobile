import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { AuthShell } from '@/components/auth-shell';
import { AppText as Text } from '@/components/app-text';
import { Button, ErrorBanner, Field, LoadingScreen } from '@/components/vera-ui';
import { useSession } from '@/session/session-provider';
import { useVeraTheme } from '@/theme/vera-theme';

export default function ServerScreen() {
  const { next } = useLocalSearchParams<{ next?: 'setup' | 'login' }>();
  const { ready, serverUrl, serverConfigured, credentials, session } = useSession();
  if (!ready) return <LoadingScreen label="Восстанавливаем адрес сервера…" />;
  if (session) return <Redirect href="/home" />;
  return (
    <ServerForm
      initialUrl={serverUrl}
      hasCredentials={Boolean(credentials)}
      alreadyConfigured={serverConfigured}
      nextRoute={next}
    />
  );
}

function ServerForm({ initialUrl, hasCredentials, alreadyConfigured, nextRoute }: { initialUrl: string; hasCredentials: boolean; alreadyConfigured: boolean; nextRoute?: 'setup' | 'login' }) {
  const { colors, dark } = useVeraTheme();
  const { width } = useWindowDimensions();
  const compact = width < 600;
  const { saveServerUrl } = useSession();
  const [serverUrl, setServerUrl] = useState(initialUrl);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function continueSetup() {
    if (!serverUrl.trim()) return setError('Введите URL сервера.');
    setSaving(true);
    setError(null);
    try {
      await saveServerUrl(serverUrl);
      router.replace(nextRoute === 'setup' ? '/setup' : nextRoute === 'login' || hasCredentials ? '/login' : '/setup');
    } catch (caught) {
      setError(errorMessage(caught, 'Не удалось сохранить URL сервера.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AuthShell scroll={false}>
        <View style={styles.center}>
          <View style={styles.heading}>
            <Text style={[styles.title, compact && styles.titleCompact, { color: colors.text }]}>Подключение к серверу</Text>
            <Text style={[styles.description, { color: colors.muted }]}>Введите адрес сервера, доступный из сети планшета</Text>
          </View>
          <View style={[styles.formCard, compact && styles.formCardCompact, { backgroundColor: dark ? 'transparent' : colors.card }]}> 
            <Field
              label="URL сервера"
              hint="Например, http://192.168.1.10:8080"
              value={serverUrl}
              onChangeText={setServerUrl}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="http://192.168.1.10:8080"
              returnKeyType="go"
              onSubmitEditing={() => void continueSetup()}
              editable={!saving}
            />
            <ErrorBanner message={error} />
            <Button title={saving ? 'Проверяем сервер…' : alreadyConfigured ? 'Проверить и сохранить' : 'Проверить и продолжить'} loading={saving} onPress={() => void continueSetup()} />
          </View>
          <Text style={[styles.note, { color: colors.muted }]}>Путь /api/v1 будет добавлен автоматически, если он не указан.</Text>
        </View>
      </AuthShell>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { width: '100%', minWidth: 0, maxWidth: 560, gap: 24, direction: 'ltr' },
  heading: { width: '100%', minWidth: 0, gap: 9, paddingHorizontal: 20 },
  title: { width: '100%', flexShrink: 1, fontSize: 34, lineHeight: 40, fontWeight: '600', textAlign: 'center' },
  titleCompact: { fontSize: 30, lineHeight: 36 },
  description: { width: '100%', flexShrink: 1, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  formCard: { width: '100%', minWidth: 0, borderRadius: 16, padding: 30, gap: 22 },
  formCardCompact: { padding: 24, gap: 18 },
  note: { paddingHorizontal: 24, fontSize: 13, lineHeight: 19, textAlign: 'center', opacity: 0.75 },
});
