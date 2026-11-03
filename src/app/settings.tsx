import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { MonitorCog, Palette, Settings2, Tablet, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { errorMessage } from '@/api/client';
import { AppShell } from '@/components/app-shell';
import { AppText as Text } from '@/components/app-text';
import { confirmAction } from '@/components/confirm-action';
import { Button, Card, ErrorBanner, Icon, StatusPill, iconNames } from '@/components/vera-ui';
import { PageHeader } from '@/components/web-layout';
import { getApiBaseUrl } from '@/config/api';
import { useSession } from '@/session/session-provider';
import { palette, useVeraTheme } from '@/theme/vera-theme';

type Tab = 'general' | 'connection' | 'appearance';

export default function SettingsScreen() {
  const { colors, dark, toggleTheme } = useVeraTheme();
  const { width, height } = useWindowDimensions();
  const { ready, session, credentials, activeCall, logout, forgetDevice } = useSession();
  const [activeTab, setActiveTab] = useState<Tab>('general');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const apiBaseUrl = configuredApiUrl();
  if (ready && !session) return <Redirect href="/login" />;

  function confirmLogout() {
    if (activeCall) return;
    confirmAction({ title: 'Завершить смену?', message: 'Для новой смены потребуется снова указать номер машины.', confirmText: 'Завершить', destructive: true, onConfirm: () => void performLogout() });
  }
  async function performLogout() {
    setLoading(true);
    setError(null);
    try {
      await logout();
      router.replace('/login');
    } catch (caught) {
      setError(errorMessage(caught, 'Не удалось завершить смену'));
    } finally {
      setLoading(false);
    }
  }
  function confirmForget() {
    confirmAction({ title: 'Сбросить подключение?', message: 'ID устройства и секрет будут удалены с планшета. Для повторного подключения понадобятся данные администратора.', confirmText: 'Сбросить', destructive: true, onConfirm: () => void performForget() });
  }
  async function performForget() {
    setLoading(true);
    setError(null);
    try {
      await forgetDevice();
      router.replace('/setup');
    } catch (caught) {
      setError(errorMessage(caught, 'Не удалось сбросить подключение'));
    } finally {
      setLoading(false);
    }
  }

  const narrow = height >= width || width < 900;
  return (
    <AppShell>
      <View style={styles.page}>
        <PageHeader title="Настройки" />
        <ErrorBanner message={error} />
        <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }, narrow && styles.panelNarrow]}>
          <ScrollView horizontal={narrow} showsHorizontalScrollIndicator={false} style={[styles.tabs, { borderColor: colors.border }, narrow && styles.tabsNarrow]} contentContainerStyle={[styles.tabsContent, narrow && styles.tabsContentNarrow]}>
            <TabButton title="Общее" icon={Settings2} active={activeTab === 'general'} onPress={() => setActiveTab('general')} />
            <TabButton title="Подключение" icon={Tablet} active={activeTab === 'connection'} onPress={() => setActiveTab('connection')} />
            <TabButton title="Оформление" icon={Palette} active={activeTab === 'appearance'} onPress={() => setActiveTab('appearance')} />
          </ScrollView>
          <ScrollView style={styles.section} contentContainerStyle={[styles.sectionContent, narrow && styles.sectionContentNarrow]} showsVerticalScrollIndicator={false}>
            {activeTab === 'general' ? (
              <>
                <SectionHeader title="Общие настройки" description="Текущая смена и служебная информация приложения." />
                <Card>
                  <View style={styles.row}>
                    <View style={[styles.icon, { backgroundColor: colors.softSuccess }]}><Icon name={iconNames.ambulance} color={palette.success} /></View>
                    <View style={styles.grow}><Text style={[styles.label, { color: colors.muted }]}>Текущая смена</Text><Text style={[styles.value, { color: colors.text }]}>Машина {session?.carNumber}</Text></View>
                    <StatusPill tone="success">Активна</StatusPill>
                  </View>
                  <View style={[styles.divider, { backgroundColor: colors.border }]} />
                  <Info label="Завершение смены" value={session?.expires_at ? new Date(session.expires_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'} />
                </Card>
                <Card><Text style={[styles.cardTitle, { color: colors.text }]}>О приложении</Text><Info label="Версия" value={Constants.expoConfig?.version ?? '1.0.0'} /><Info label="Приложение" value="Вера · бригада скорой" /></Card>
                <View style={styles.actions}>
                  {activeCall ? <Text style={[styles.help, { color: colors.muted }]}>Сначала завершите или отмените активный вызов.</Text> : null}
                  <Button title="Завершить смену" variant="danger" onPress={confirmLogout} loading={loading} disabled={Boolean(activeCall)} />
                </View>
              </>
            ) : activeTab === 'connection' ? (
              <>
                <SectionHeader title="Подключение планшета" description="Параметры доступа к серверу и идентификатор этого устройства." />
                <Card><View style={styles.cardHeading}><MonitorCog size={18} color={colors.text} /><Text style={[styles.cardTitle, { color: colors.text }]}>Сервер</Text></View><Info label="API" value={apiBaseUrl} /><Info label="Устройство" value={credentials?.deviceId ?? '—'} mono /></Card>
                <Pressable accessibilityRole="button" disabled={Boolean(activeCall) || loading} onPress={confirmForget} style={[styles.dangerAction, { backgroundColor: colors.softDanger }, (activeCall || loading) && styles.disabled]}><Trash2 size={16} color={palette.danger} /><Text style={styles.dangerText}>Сбросить подключение планшета</Text></Pressable>
              </>
            ) : (
              <>
                <SectionHeader title="Оформление" description="Цветовая тема интерфейса применяется ко всем экранам приложения." />
                <Card><View style={styles.row}><Palette size={20} color={colors.text} /><View style={styles.grow}><Text style={[styles.value, { color: colors.text }]}>{dark ? 'Тёмная тема' : 'Светлая тема'}</Text><Text style={[styles.help, { color: colors.muted }]}>Сейчас используется {dark ? 'тёмное' : 'светлое'} оформление</Text></View></View><Button title={dark ? 'Включить светлую тему' : 'Включить тёмную тему'} variant="secondary" onPress={toggleTheme} /></Card>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </AppShell>
  );
}

function configuredApiUrl() { try { return getApiBaseUrl(); } catch { return 'Не настроен'; } }

function TabButton({ title, icon: TabIcon, active, onPress }: { title: string; icon: typeof Settings2; active: boolean; onPress: () => void }) {
  const { colors } = useVeraTheme();
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={onPress} style={[styles.tabButton, active && { backgroundColor: palette.primary }]}><TabIcon size={19} color={active ? palette.white : colors.text} /><Text style={[styles.tabText, { color: active ? palette.white : colors.text }]}>{title}</Text></Pressable>;
}
function SectionHeader({ title, description }: { title: string; description: string }) { const { colors } = useVeraTheme(); return <View style={styles.sectionHeader}><Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text><Text style={[styles.sectionDescription, { color: colors.muted }]}>{description}</Text></View>; }
function Info({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) { const { colors } = useVeraTheme(); return <View style={styles.info}><Text style={[styles.label, { color: colors.muted }]}>{label}</Text><Text selectable style={[styles.infoValue, mono && styles.mono, { color: colors.text }]}>{value}</Text></View>; }

const styles = StyleSheet.create({
  page: { flex: 1, minWidth: 0, minHeight: 0, direction: 'ltr' },
  panel: { flex: 1, minHeight: 0, flexDirection: 'row', overflow: 'hidden', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth }, panelNarrow: { flexDirection: 'column' },
  tabs: { width: 220, flexGrow: 0, borderRightWidth: StyleSheet.hairlineWidth }, tabsNarrow: { width: '100%', height: 68, borderRightWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth }, tabsContent: { padding: 10, gap: 6 }, tabsContentNarrow: { flexDirection: 'row', alignItems: 'center' },
  tabButton: { minHeight: 48, flexShrink: 0, borderRadius: 10, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }, tabText: { flexShrink: 0, fontSize: 15, fontWeight: '500' },
  section: { flex: 1 }, sectionContent: { width: '100%', maxWidth: 920, alignSelf: 'center', padding: 28, gap: 16 }, sectionContentNarrow: { padding: 18 }, sectionHeader: { marginBottom: 8 }, sectionTitle: { flexShrink: 1, fontSize: 23, lineHeight: 29, fontWeight: '600' }, sectionDescription: { maxWidth: 680, flexShrink: 1, marginTop: 7, fontSize: 15, lineHeight: 22 },
  row: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14 }, grow: { flex: 1, minWidth: 0, gap: 3 }, icon: { width: 48, height: 48, flexShrink: 0, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, label: { flexShrink: 1, fontSize: 13, fontWeight: '500' }, value: { flexShrink: 1, fontSize: 17, fontWeight: '600' }, help: { flexShrink: 1, fontSize: 13, lineHeight: 19, marginTop: 3 }, divider: { height: StyleSheet.hairlineWidth }, cardTitle: { flexShrink: 1, fontSize: 17, fontWeight: '600' }, cardHeading: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 }, info: { minWidth: 0, gap: 5 }, infoValue: { flexShrink: 1, fontSize: 15, lineHeight: 22 }, mono: { fontFamily: 'monospace', fontSize: 13 }, actions: { alignItems: 'flex-start' },
  dangerAction: { maxWidth: '100%', minHeight: 48, alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 9 }, dangerText: { flexShrink: 1, color: palette.danger, fontSize: 14, fontWeight: '600' }, disabled: { opacity: 0.5 },
});
