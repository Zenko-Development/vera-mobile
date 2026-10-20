import { Redirect, router } from 'expo-router';
import { ListTodo } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { authorizedRequest, errorMessage } from '@/api/client';
import type { ApiEnvelope, ChecklistRun, ChecklistSummary } from '@/api/types';
import { AppText as Text } from '@/components/app-text';
import { AppShell } from '@/components/app-shell';
import { BrandLoader, Card, EmptyState, ErrorBanner, Icon, StatusPill, WarningBanner, iconNames } from '@/components/vera-ui';
import { PageHeader } from '@/components/web-layout';
import { useSession } from '@/session/session-provider';
import { palette, useVeraTheme } from '@/theme/vera-theme';

export default function ChecklistsScreen() {
  const { colors } = useVeraTheme();
  const { width, height } = useWindowDimensions();
  const portrait = height >= width;
  const compact = width < 700;
  const { ready, session, activeCall, activeRun, setActiveRun } = useSession();
  const [items, setItems] = useState<ChecklistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await authorizedRequest<ApiEnvelope<ChecklistSummary[]>>('/device/checklists');
      setItems(response.data);
    } catch (caught) { setError(errorMessage(caught, 'Не удалось загрузить формы')); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (!ready || !session) return;
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [ready, session, load]);

  if (ready && !session) return <Redirect href="/login" />;

  async function start(checklist: ChecklistSummary) {
    if (!activeCall) return setError('Сначала начните вызов.');
    setStartingId(checklist.id);
    setError(null);
    try {
      const response = await authorizedRequest<ApiEnvelope<ChecklistRun>>('/checklist-runs/', {
        method: 'POST', idempotent: true,
        body: JSON.stringify({ checklist_id: checklist.id, emergency_call_id: activeCall.id }),
      });
      setActiveRun(response.data);
      router.push({ pathname: '/checklist/[runId]', params: { runId: response.data.id } });
    } catch (caught) { setError(errorMessage(caught, 'Не удалось начать заполнение')); }
    finally { setStartingId(null); }
  }

  return (
    <AppShell>
      <View style={styles.page}>
      <PageHeader title="Формы" counter={items.length} />
      <View style={[styles.toolbar, portrait && styles.toolbarPortrait, { backgroundColor: colors.card, borderColor: colors.border }]}><View style={styles.activeTool}><ListTodo size={16} color={palette.white} /><Text style={styles.activeToolText}>Медицинские формы</Text><Text style={styles.activeToolCount}>{items.length}</Text></View></View>
      {!activeCall && <WarningBanner message="Нет активного вызова. Начните его на главном экране." />}
      <ErrorBanner message={error} />
      {loading ? (
        <View style={[styles.workspace, styles.loaderWorkspace, { borderColor: colors.border }]}><BrandLoader label="Загружаем медицинские формы…" /></View>
      ) : (
      <ScrollView style={[styles.workspace, { backgroundColor: colors.card, borderColor: colors.border }]} contentContainerStyle={[styles.content, portrait && styles.contentPortrait]} showsVerticalScrollIndicator={false}>
      {activeRun ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Продолжить текущую форму" onPress={() => router.push({ pathname: '/checklist/[runId]', params: { runId: activeRun.id } })} style={({ pressed }) => pressed && styles.pressed}>
        <Card>
          <View style={[styles.row, compact && styles.rowCompact]}>
            <View style={[styles.iconBox, compact && styles.iconBoxCompact, { backgroundColor: colors.softWarning }]}><Icon name={iconNames.form} color={palette.warning} /></View>
            <View style={styles.textBlock}>
              <StatusPill tone="warning">Не завершена</StatusPill>
              <Text style={[styles.name, { color: colors.text }]}>Текущая форма</Text>
              <Text style={[styles.description, { color: colors.muted }]}>Продолжите с сохранённого вопроса.</Text>
            </View>
            <Icon name={iconNames.arrow} color={colors.text} />
          </View>
        </Card>
        </Pressable>
      ) : null}
      {items.length === 0 ? <Card><EmptyState title="Нет опубликованных форм" description="Администратор ещё не опубликовал доступные формы." /></Card> : items.map((item) => (
        <Pressable accessibilityRole="button" accessibilityLabel={`Открыть форму ${item.name}`} key={item.id} disabled={!activeCall || Boolean(activeRun) || Boolean(startingId)} onPress={() => void start(item)} style={({ pressed }) => [pressed && styles.pressed, (!activeCall || Boolean(activeRun)) && styles.disabled]}>
          <Card>
            <View style={[styles.row, compact && styles.rowCompact]}>
              <View style={[styles.iconBox, compact && styles.iconBoxCompact, { backgroundColor: colors.softPrimary }]}><Icon name={iconNames.form} color={palette.primaryStrong} /></View>
              <View style={styles.textBlock}>
                <View style={styles.inline}><Text style={[styles.name, { color: colors.text }]}>{item.name}</Text><Text style={[styles.version, { color: colors.muted }]}>v{item.version}</Text></View>
                <Text style={[styles.description, { color: colors.muted }]}>{item.description || 'Клиническая оценка состояния пациента'}</Text>
              </View>
              <Icon name={iconNames.arrow} color={startingId === item.id ? palette.primary : colors.faint} />
            </View>
          </Card>
        </Pressable>
      ))}
      </ScrollView>
      )}
      </View>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minWidth: 0, minHeight: 0, direction: 'ltr' },
  toolbar: { minHeight: 64, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 10, marginBottom: 14, flexDirection: 'row', alignItems: 'center' },
  toolbarPortrait: { minHeight: 58 },
  activeTool: { minHeight: 44, borderRadius: 10, backgroundColor: palette.primary, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 }, activeToolText: { color: palette.white, fontSize: 14, fontWeight: '600' }, activeToolCount: { color: 'rgba(255,255,255,0.72)', fontSize: 13 },
  workspace: { flex: 1, minHeight: 0, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  content: { flexGrow: 1, gap: 12, padding: 16, width: '100%' },
  contentPortrait: { padding: 12 },
  loaderWorkspace: { overflow: 'hidden' },
  row: { minWidth: 0, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 15 },
  rowCompact: { gap: 11 },
  iconBox: { width: 56, height: 56, flexShrink: 0, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  iconBoxCompact: { width: 48, height: 48, borderRadius: 14 },
  textBlock: { flex: 1, minWidth: 0, gap: 5 },
  inline: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 18, lineHeight: 23, fontWeight: '700', flexShrink: 1 },
  description: { flexShrink: 1, fontSize: 14, lineHeight: 20 },
  version: { flexShrink: 0, fontSize: 12, fontWeight: '700' },
  pressed: { opacity: 0.72, transform: [{ translateY: 1 }] },
  disabled: { opacity: 0.52 },
});
