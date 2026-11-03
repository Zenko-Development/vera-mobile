import { Redirect, router } from 'expo-router';
import { Activity, ArrowRight, FileText, LoaderCircle, Plus, RefreshCw } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { getCallHistory, type CallHistoryItem, upsertCallHistory } from '@/api/call-history';
import { ApiError, authorizedRequest, errorMessage } from '@/api/client';
import type { ApiEnvelope, ChecklistRun, ChecklistSummary, EmergencyCall } from '@/api/types';
import { AppText as Text } from '@/components/app-text';
import { AppShell } from '@/components/app-shell';
import { ErrorBanner } from '@/components/vera-ui';
import { PageHeader } from '@/components/web-layout';
import { useSession } from '@/session/session-provider';
import { palette, useVeraTheme } from '@/theme/vera-theme';

export default function CallsScreen() {
  const { colors } = useVeraTheme();
  const { width, height } = useWindowDimensions();
  const portrait = height >= width;
  const { ready, session, activeCall, activeRun, lastRunId, refreshOperationalState, setActiveCall, setActiveRun } = useSession();
  const [history, setHistory] = useState<CallHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    let items = await getCallHistory();
    if (activeCall) {
      items = await upsertCallHistory({
        id: activeCall.id,
        status: activeCall.status,
        startedAt: activeCall.started_at,
        completedAt: activeCall.completed_at,
      });
    }
    setHistory(items);
  }, [activeCall]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadHistory().catch((caught) => setError(errorMessage(caught, 'Не удалось загрузить историю вызовов')));
    }, 0);
    return () => clearTimeout(timer);
  }, [loadHistory]);

  const rows = useMemo(() => history, [history]);
  if (ready && !session) return <Redirect href="/login" />;

  async function refresh() {
    setRefreshing(true);
    setError(null);
    try {
      await refreshOperationalState();
      await loadHistory();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRefreshing(false);
    }
  }

  async function beginFlow() {
    setLoading(true);
    setError(null);
    try {
      let call = activeCall;
      if (!call) {
        const response = await authorizedRequest<ApiEnvelope<EmergencyCall>>('/emergency-calls/', { method: 'POST', idempotent: true });
        call = response.data;
        await setActiveCall(call);
        setHistory(await upsertCallHistory({ id: call.id, status: call.status, startedAt: call.started_at, completedAt: call.completed_at }));
      }

      if (activeRun) {
        router.push({ pathname: '/checklist/[runId]', params: { runId: activeRun.id } });
        return;
      }
      if (lastRunId) {
        router.push({ pathname: '/map', params: { runId: lastRunId } });
        return;
      }

      const catalog = await authorizedRequest<ApiEnvelope<ChecklistSummary[]>>('/device/checklists');
      if (catalog.data.length === 0) throw new Error('Нет опубликованных медицинских форм.');
      if (catalog.data.length > 1) {
        router.push('/checklists');
        return;
      }
      const runResponse = await authorizedRequest<ApiEnvelope<ChecklistRun>>('/checklist-runs/', {
        method: 'POST',
        idempotent: true,
        body: JSON.stringify({ checklist_id: catalog.data[0].id, emergency_call_id: call.id }),
      });
      setActiveRun(runResponse.data);
      router.push({ pathname: '/checklist/[runId]', params: { runId: runResponse.data.id } });
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) await refreshOperationalState();
      setError(errorMessage(caught, 'Не удалось начать вызов'));
    } finally {
      setLoading(false);
    }
  }

  function openActiveCall() {
    if (activeRun) router.push({ pathname: '/checklist/[runId]', params: { runId: activeRun.id } });
    else if (lastRunId) router.push({ pathname: '/map', params: { runId: lastRunId } });
    else router.push('/checklists');
  }

  return (
    <AppShell>
      <View style={styles.page}>
        <PageHeader title="Вызовы" counter={rows.length} />

        <View style={[styles.toolbar, portrait && styles.toolbarPortrait, { backgroundColor: colors.card, borderColor: colors.border }]}> 
          <View style={styles.activeTool}>
            <Activity size={16} color={palette.white} />
            <Text style={styles.activeToolText}>Вызовы</Text>
            <Text style={styles.activeToolCount}>{rows.length}</Text>
          </View>
          <View style={[styles.toolbarActions, portrait && styles.toolbarActionsPortrait]}>
            <Pressable accessibilityRole="button" onPress={() => void refresh()} disabled={refreshing} style={[styles.outlineButton, portrait && styles.toolbarButtonPortrait, { borderColor: colors.border, backgroundColor: colors.card }]}> 
              <RefreshCw size={16} color={colors.text} />
              <Text style={[styles.outlineButtonText, { color: colors.text }]}>{refreshing ? 'Обновление…' : 'Обновить'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void beginFlow()} disabled={loading || Boolean(activeCall)} style={[styles.primaryButton, portrait && styles.toolbarButtonPortrait, (loading || activeCall) && styles.disabled]}>
              {loading ? <LoaderCircle size={17} color={palette.white} /> : <Plus size={17} color={palette.white} />}
              <Text style={styles.primaryButtonText}>Новый вызов</Text>
            </Pressable>
          </View>
        </View>
        <ErrorBanner message={error} />

        <View style={[styles.tableCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <ScrollView horizontal style={styles.tableScroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tableWidth}>
            <View style={styles.table}>
              <View style={[styles.tableHeader, { borderColor: colors.border }]}>
                <HeaderCell width={150}>ВЫЗОВ</HeaderCell>
                <HeaderCell width={130}>НАЧАЛО</HeaderCell>
                <HeaderCell width={130}>СТАТУС</HeaderCell>
                <HeaderCell width={210}>РЕЗУЛЬТАТ</HeaderCell>
                <HeaderCell width={210}>НАПРАВЛЕНИЕ</HeaderCell>
                <HeaderCell width={88}>{' '}</HeaderCell>
              </View>
              {rows.length === 0 ? (
                <View style={styles.empty}>
                  <FileText size={30} color={colors.faint} />
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>Вызовов пока нет</Text>
                  <Text style={[styles.emptyText, { color: colors.muted }]}>Нажмите «Новый вызов», чтобы сразу перейти к медицинской форме.</Text>
                </View>
              ) : rows.map((item) => {
                const current = activeCall?.id === item.id;
                return (
                  <Pressable accessibilityRole="button" key={item.id} disabled={!current} onPress={current ? openActiveCall : undefined} style={({ pressed }) => [styles.tableRow, { borderColor: colors.border }, pressed && styles.pressed]}>
                    <Cell width={150}><Text style={[styles.callId, { color: colors.text }]}>#{item.id.slice(0, 8).toUpperCase()}</Text></Cell>
                    <Cell width={130}><Text style={[styles.cellText, { color: colors.text }]}>{formatDate(item.startedAt)}</Text></Cell>
                    <Cell width={130}><StatusBadge status={item.status} /></Cell>
                    <Cell width={210}><Text style={[styles.cellText, { color: item.resultTitle ? colors.text : colors.muted }]}>{item.resultTitle ?? (current && activeRun ? 'Форма заполняется' : '—')}</Text></Cell>
                    <Cell width={210}><Text style={[styles.cellText, { color: item.hospitalName ? colors.text : colors.muted }]}>{item.hospitalName ?? '—'}</Text></Cell>
                    <Cell width={88}>{current ? <View style={styles.rowAction}><Text style={{ color: palette.primaryStrong, fontSize: 12, fontWeight: '700' }}>Открыть</Text><ArrowRight size={14} color={palette.primaryStrong} /></View> : null}</Cell>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </View>
    </AppShell>
  );
}

function HeaderCell({ children, width }: { children: ReactNode; width: number }) {
  const { colors } = useVeraTheme();
  return <View style={[styles.cell, { width }]}><Text style={[styles.headerText, { color: colors.muted }]}>{children}</Text></View>;
}
function Cell({ children, width }: { children: ReactNode; width: number }) {
  return <View style={[styles.cell, { width }]}>{children}</View>;
}
function StatusBadge({ status }: { status: CallHistoryItem['status'] }) {
  const { colors } = useVeraTheme();
  const config = status === 'active' ? ['Активен', palette.primaryStrong, colors.softPrimary] : status === 'completed' ? ['Завершён', palette.success, colors.softSuccess] : ['Отменён', palette.danger, colors.softDanger];
  return <View style={[styles.badge, { backgroundColor: config[2] }]}><View style={[styles.badgeDot, { backgroundColor: config[1] }]} /><Text style={[styles.badgeText, { color: config[1] }]}>{config[0]}</Text></View>;
}
function formatDate(value: string) {
  return new Date(value).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

const styles = StyleSheet.create({
  page: { flex: 1, minWidth: 0, minHeight: 0, direction: 'ltr' },
  toolbar: { minHeight: 64, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 10, marginBottom: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  toolbarPortrait: { alignItems: 'stretch', flexDirection: 'column' },
  activeTool: { minHeight: 44, borderRadius: 10, backgroundColor: palette.primary, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  activeToolText: { color: palette.white, fontSize: 14, fontWeight: '600' },
  activeToolCount: { color: 'rgba(255,255,255,0.72)', fontSize: 13 },
  toolbarActions: { minWidth: 0, flexDirection: 'row', gap: 9 },
  toolbarActionsPortrait: { width: '100%', flexWrap: 'wrap' },
  toolbarButtonPortrait: { minWidth: 160, flexGrow: 1, flexBasis: 160 },
  primaryButton: { minHeight: 44, borderRadius: 10, backgroundColor: palette.primary, paddingHorizontal: 16, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  primaryButtonText: { flexShrink: 1, color: palette.white, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  outlineButton: { minHeight: 44, borderRadius: 10, borderWidth: 1, paddingHorizontal: 16, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  outlineButtonText: { flexShrink: 1, fontSize: 14, fontWeight: '500', textAlign: 'center' },
  disabled: { opacity: 0.5 },
  tableCard: { flex: 1, minHeight: 180, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  tableScroller: { flex: 1 },
  tableWidth: { minWidth: 918, flexGrow: 1 },
  table: { flex: 1, minWidth: 918 },
  tableHeader: { height: 50, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center' },
  tableRow: { minHeight: 64, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center' },
  cell: { minWidth: 0, flexShrink: 0, paddingHorizontal: 14, paddingVertical: 9, justifyContent: 'center', flexGrow: 1 },
  headerText: { fontSize: 12, fontWeight: '600' },
  callId: { fontSize: 14, fontWeight: '600', fontFamily: 'monospace' },
  cellText: { fontSize: 14 },
  badge: { alignSelf: 'flex-start', height: 30, paddingHorizontal: 10, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 7 },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  rowAction: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  empty: { minWidth: 918, flex: 1, minHeight: 260, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptyText: { fontSize: 14, lineHeight: 20, maxWidth: 400, textAlign: 'center' },
  pressed: { backgroundColor: 'rgba(51,187,255,0.06)' },
});
