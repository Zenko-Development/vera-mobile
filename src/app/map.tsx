import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Building2, CheckCircle2, MapPinned, Navigation, RefreshCw, Route, TriangleAlert } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { patchCallHistory } from '@/api/call-history';
import { ApiError, authorizedRequest, errorMessage } from '@/api/client';
import { removeSecure, storageKeys } from '@/api/storage';
import type { ApiEnvelope, ArrivalEstimate, CallLocation, ChecklistResult, Destination, DestinationCandidate, DestinationOperatingRoom, EmergencyCall } from '@/api/types';
import { AppText as Text } from '@/components/app-text';
import { AppShell } from '@/components/app-shell';
import { confirmAction } from '@/components/confirm-action';
import { RouteMap } from '@/components/route-map';
import type { MapPoint } from '@/components/route-map-html';
import { ErrorBanner } from '@/components/vera-ui';
import { PageHeader } from '@/components/web-layout';
import { geocodeHospital } from '@/services/geocoding';
import { sendCurrentLocation, stopBackgroundTracking } from '@/services/location-task';
import { toCoordinatePoint } from '@/services/location-utils';
import { useSession } from '@/session/session-provider';
import { palette, useVeraTheme } from '@/theme/vera-theme';

export default function MapScreen() {
  const { colors, dark } = useVeraTheme();
  const { width, height } = useWindowDimensions();
  const portrait = height >= width;
  const stacked = portrait || width < 1050;
  const params = useLocalSearchParams<{ runId?: string }>();
  const { ready, session, activeCall, lastRunId, policy, setActiveCall, setLastRunId, refreshOperationalState } = useSession();
  const [result, setResult] = useState<ChecklistResult | null>(null);
  const [destination, setDestination] = useState<Destination | null>(null);
  const [eta, setEta] = useState<ArrivalEstimate | null>(null);
  const [location, setLocation] = useState<CallLocation | null>(null);
  const [currentDeviceLocation, setCurrentDeviceLocation] = useState<{ callId: string; point: MapPoint } | null>(null);
  const [hospitalPoint, setHospitalPoint] = useState<MapPoint | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hospital = useMemo(() => eta
    ? { name: eta.hospital_name, address: eta.hospital_address }
    : selectedHospital(destination), [destination, eta]);
  const selectedCandidate = useMemo(
    () => destination?.candidates.find((candidate) => candidate.hospital_id === destination.selected_hospital_id) ?? null,
    [destination],
  );
  const serverVehiclePoint = useMemo(() => toCoordinatePoint(location), [location]);
  const vehiclePoint = currentDeviceLocation && currentDeviceLocation.callId === activeCall?.id
    ? currentDeviceLocation.point
    : serverVehiclePoint;

  const load = useCallback(async (quiet = false) => {
    if (!activeCall) return;
    if (!quiet) setLoading(true);
    try {
      const runId = params.runId ?? lastRunId;
      const [destinationData, resultData, etaData, locationData] = await Promise.all([
        optionalRequest<Destination>(`/emergency-calls/${activeCall.id}/destination`),
        runId ? optionalRequest<ChecklistResult>(`/checklist-runs/${runId}/result`) : Promise.resolve(null),
        optionalRequest<ArrivalEstimate>(`/emergency-calls/${activeCall.id}/arrival-estimate`),
        optionalRequest<CallLocation>(`/emergency-calls/${activeCall.id}/location`),
      ]);
      setDestination(destinationData); setResult(resultData); setEta(etaData); setLocation(locationData); setError(null);
      const selected = etaData ? { name: etaData.hospital_name, address: etaData.hospital_address } : selectedHospital(destinationData);
      const pointFromApi = selectedHospitalPoint(destinationData, etaData);
      if ((destinationData?.status === 'selected' || etaData) && (pointFromApi || selected.address)) {
        setHospitalPoint(pointFromApi ?? (selected.address ? await geocodeHospital(selected.address, selected.name) : null));
        await patchCallHistory(activeCall.id, { hospitalName: selected.name, resultTitle: resultData?.title });
      } else {
        setHospitalPoint(null);
        if (resultData) await patchCallHistory(activeCall.id, { resultTitle: resultData.title });
      }
    } catch (caught) { if (!quiet) setError(errorMessage(caught, 'Не удалось загрузить карту')); }
    finally { if (!quiet) setLoading(false); }
  }, [activeCall, lastRunId, params.runId]);

  useEffect(() => { if (!ready || !session || !activeCall) return; const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [ready, session, activeCall, load]);
  useEffect(() => { if (!ready || !activeCall) return; const timer = setInterval(() => void load(true), Math.max(15, policy?.active_call_interval_seconds ?? 15) * 1000); return () => clearInterval(timer); }, [ready, activeCall, policy?.active_call_interval_seconds, load]);
  if (ready && !session) return <Redirect href="/login" />;

  async function resolve() {
    if (!activeCall) return; setLoading(true); setError(null);
    try {
      const current = await sendCurrentLocation().catch(() => null);
      const point = current ? toCoordinatePoint(current.coords) : null;
      if (point) setCurrentDeviceLocation({ callId: activeCall.id, point });
      const response = await authorizedRequest<ApiEnvelope<Destination>>(`/emergency-calls/${activeCall.id}/destination/resolve`, { method: 'POST', idempotent: true });
      setDestination(response.data);
      await load(true);
    }
    catch (caught) { setError(errorMessage(caught, 'Не удалось подобрать больницу')); }
    finally { setLoading(false); }
  }
  async function select(candidate: DestinationCandidate) {
    if (!activeCall) return; setLoading(true); setError(null);
    try {
      const response = await authorizedRequest<ApiEnvelope<Destination>>(`/emergency-calls/${activeCall.id}/destination/select`, { method: 'POST', idempotent: true, body: JSON.stringify({ hospital_id: candidate.hospital_id }) });
      setDestination(response.data);
      await patchCallHistory(activeCall.id, { hospitalName: candidateName(candidate) });
      const current = await sendCurrentLocation().catch(() => null);
      const point = current ? toCoordinatePoint(current.coords) : null;
      if (point) setCurrentDeviceLocation({ callId: activeCall.id, point });
      await load(true);
    }
    catch (caught) {
      setError(caught instanceof ApiError && caught.status === 409
        ? 'Эту больницу сейчас нельзя выбрать: направление изменилось или кандидат не соответствует условиям маршрута. Обновите данные и выберите другой центр.'
        : errorMessage(caught, 'Не удалось выбрать больницу'));
    }
    finally { setLoading(false); }
  }
  async function refreshPosition() {
    setLoading(true); setError(null);
    try {
      const current = await sendCurrentLocation();
      const point = toCoordinatePoint(current.coords);
      if (point && activeCall) setCurrentDeviceLocation({ callId: activeCall.id, point });
      await load(true);
    }
    catch (caught) { setError(errorMessage(caught, 'Не удалось обновить геопозицию')); }
    finally { setLoading(false); }
  }
  function confirmClose(mode: 'complete' | 'cancel') {
    if (!activeCall) return;
    confirmAction({ title: mode === 'complete' ? 'Завершить вызов?' : 'Отменить вызов?', message: mode === 'complete' ? 'Убедитесь, что пациент передан.' : 'Вызов будет помечен как отменён.', confirmText: mode === 'complete' ? 'Завершить' : 'Отменить', destructive: mode === 'cancel', onConfirm: () => void closeCall(mode) });
  }
  async function closeCall(mode: 'complete' | 'cancel') {
    if (!activeCall) return; setLoading(true); setError(null);
    try {
      const response = await authorizedRequest<ApiEnvelope<EmergencyCall>>(`/emergency-calls/${activeCall.id}/${mode}`, { method: 'POST', idempotent: true });
      await patchCallHistory(activeCall.id, { status: response.data.status, completedAt: response.data.completed_at, resultTitle: result?.title, hospitalName: hospital.name });
      await stopBackgroundTracking().catch(() => undefined); await removeSecure(storageKeys.lastRunId); await setLastRunId(null); await setActiveCall(null); await refreshOperationalState(); router.replace('/home');
    } catch (caught) { setError(errorMessage(caught, `Не удалось ${mode === 'complete' ? 'завершить' : 'отменить'} вызов`)); setLoading(false); }
  }

  return (
    <AppShell>
      <View style={styles.page}>
        <PageHeader title="Карта" />
        <View style={[styles.toolbar, portrait && styles.toolbarPortrait, { backgroundColor: colors.card, borderColor: colors.border }]}> 
          <View style={styles.activeTool}><Route size={16} color={palette.white} /><Text style={styles.activeToolText}>Маршрут</Text></View>
          <View style={styles.toolbarStatus}><View style={[styles.statusDot, { backgroundColor: location?.is_fresh ? palette.success : palette.warning }]} /><Text style={[styles.toolbarText, { color: colors.muted }]}>{location ? `GPS ${formatTime(location.captured_at)}` : 'GPS ожидается'}</Text></View>
          <Pressable accessibilityLabel="Обновить геопозицию" accessibilityRole="button" onPress={() => void refreshPosition()} disabled={!activeCall || loading} style={({ pressed }) => [styles.refreshButton, pressed && styles.pressed, (!activeCall || loading) && styles.disabled]}><RefreshCw size={16} color={colors.text} /></Pressable>
        </View>
        <ErrorBanner message={error} />
        <View style={[styles.workspaceCard, { borderColor: colors.border, backgroundColor: colors.card }, stacked && styles.workspaceNarrow]}>
          <View style={styles.mapPane}>
            <RouteMap vehicle={vehiclePoint} hospital={hospitalPoint} dark={dark} />
            <View style={[styles.legend, { backgroundColor: colors.card, borderColor: colors.border }]}><LegendDot color={palette.success} label="Машина" /><LegendDot color={palette.primary} label="Больница" /></View>
          </View>
          <View style={[styles.aside, { borderColor: colors.border }, stacked && styles.asideNarrow, portrait && styles.asidePortrait]}>
            <View style={styles.asideHeader}><Text style={[styles.asideTitle, { color: colors.text }]}>Текущий вызов</Text><Text style={[styles.asideCounter, { color: colors.muted }]}>{activeCall ? 1 : 0}</Text></View>
          <ScrollView style={styles.panel} contentContainerStyle={styles.panelContent} showsVerticalScrollIndicator={false}>
            {!activeCall ? <PanelCard icon={<MapPinned color={colors.muted} size={20} />} title="Нет активного вызова"><Text style={[styles.copy, { color: colors.muted }]}>Начните новый вызов на странице «Вызовы».</Text><Action title="Перейти к вызовам" onPress={() => router.replace('/home')} /></PanelCard> : null}
            {activeCall && result ? <PanelCard icon={<CheckCircle2 color={palette.success} size={20} />} title={result.title}><Text style={[styles.copy, { color: colors.muted }]}>{result.message}</Text></PanelCard> : null}
            {activeCall && !destination ? <PanelCard icon={<Route color={palette.primaryStrong} size={20} />} title="Направление не рассчитано"><Text style={[styles.copy, { color: colors.muted }]}>Отправим актуальную GPS-точку и подберём профильный центр.</Text><Action title="Подобрать больницу" onPress={() => void resolve()} loading={loading} /></PanelCard> : null}
            {destination?.status === 'no_candidates' ? <PanelCard icon={<TriangleAlert color={palette.warning} size={20} />} title="Нет доступного направления"><Text style={[styles.copy, { color: colors.muted }]}>Подходящего центра с требуемыми ресурсами не найдено. Если ниже показаны варианты, состояния операционных зафиксированы в момент расчёта. Свяжитесь с диспетчером для ручного назначения.</Text>{destination.candidates.length ? <View style={styles.candidateList}>{destination.candidates.map((candidate) => <CandidateCard key={candidate.id} candidate={candidate} />)}</View> : null}<Action title="Проверить решение" onPress={() => void load()} loading={loading} secondary /></PanelCard> : null}
            {destination?.status === 'awaiting_selection' ? <PanelCard icon={<Building2 color={palette.primaryStrong} size={20} />} title="Выберите больницу"><Text style={[styles.copy, { color: colors.muted }]}>Состояния операционных зафиксированы в момент расчёта маршрута.</Text><View style={styles.candidateList}>{destination.candidates.map((candidate) => <CandidateCard key={candidate.id} candidate={candidate} disabled={loading} onPress={() => void select(candidate)} />)}</View></PanelCard> : null}
            {activeCall && destination?.status === 'selected' ? <PanelCard icon={<Navigation color={palette.primaryStrong} size={20} />} title={hospital.name}><Text style={[styles.copy, { color: colors.muted }]}>{hospital.address}</Text>{selectedCandidate ? <OperatingSnapshot candidate={selectedCandidate} compact /> : null}<View style={styles.metrics}><Metric label="В пути" value={eta ? formatDuration(eta.estimated_travel_seconds) : '—'} /><Metric label="Прибытие" value={eta ? formatTime(eta.estimated_arrival_at) : '—'} /><Metric label="Расстояние" value={eta ? formatDistance(eta.distance_meters) : '—'} /></View><View style={[styles.freshness, { backgroundColor: eta?.location_is_fresh ? colors.softSuccess : colors.softWarning }]}><Text style={{ color: eta?.location_is_fresh ? palette.success : palette.warning, fontSize: 11, fontWeight: '700' }}>{eta?.location_is_fresh ? 'GPS актуален' : 'GPS требует обновления'}</Text></View><Action title="Обновить позицию" onPress={() => void refreshPosition()} loading={loading} secondary icon /></PanelCard> : null}
            {activeCall ? <View style={styles.closeActions}><Action title="Завершить вызов" onPress={() => confirmClose('complete')} loading={loading} /><Action title="Отменить вызов" onPress={() => confirmClose('cancel')} loading={loading} danger /></View> : null}
          </ScrollView>
          </View>
        </View>
      </View>
    </AppShell>
  );
}

function PanelCard({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) { const { colors } = useVeraTheme(); return <View style={[styles.panelCard, { backgroundColor: colors.card, borderColor: colors.border }]}><View style={styles.panelTitleRow}>{icon}<Text style={[styles.panelTitle, { color: colors.text }]}>{title}</Text></View>{children}</View>; }
function Action({ title, onPress, loading, secondary, danger, icon }: { title: string; onPress: () => void; loading?: boolean; secondary?: boolean; danger?: boolean; icon?: boolean }) { const { colors } = useVeraTheme(); return <Pressable accessibilityRole="button" accessibilityState={{ disabled: loading, busy: loading }} disabled={loading} onPress={onPress} style={[styles.action, { backgroundColor: danger ? colors.softDanger : secondary ? colors.input : palette.primary, borderColor: danger ? colors.softDanger : secondary ? colors.border : palette.primary }, loading && styles.disabled]}>{icon ? <RefreshCw size={17} color={colors.text} /> : null}<Text style={{ color: danger ? palette.danger : secondary ? colors.text : palette.white, fontSize: 14, fontWeight: '700' }}>{loading ? 'Подождите…' : title}</Text></Pressable>; }
function Metric({ label, value }: { label: string; value: string }) { const { colors } = useVeraTheme(); return <View style={styles.metric}><Text style={[styles.metricLabel, { color: colors.muted }]}>{label}</Text><Text style={[styles.metricValue, { color: colors.text }]}>{value}</Text></View>; }
function LegendDot({ color, label }: { color: string; label: string }) { const { colors } = useVeraTheme(); return <View style={styles.legendItem}><View style={[styles.dot, { backgroundColor: color }]} /><Text style={{ color: colors.text, fontSize: 13 }}>{label}</Text></View>; }
function CandidateCard({ candidate, disabled = false, onPress }: { candidate: DestinationCandidate; disabled?: boolean; onPress?: () => void }) {
  const { colors } = useVeraTheme();
  const content = <><Text style={[styles.candidateName, { color: colors.text }]}>{candidateName(candidate)}</Text><Text style={[styles.candidateAddress, { color: colors.muted }]}>{candidateAddress(candidate)}</Text><OperatingSnapshot candidate={candidate} /></>;
  if (!onPress) return <View style={[styles.candidate, { borderColor: colors.border, backgroundColor: colors.input }]}>{content}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Выбрать ${candidateName(candidate)}`} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.candidate, { borderColor: colors.border, backgroundColor: colors.input }, pressed && styles.pressed, disabled && styles.disabled]}>{content}</Pressable>;
}
function OperatingSnapshot({ candidate, compact = false }: { candidate: DestinationCandidate; compact?: boolean }) {
  const { colors } = useVeraTheme();
  const toneColor = candidate.operating_available ? palette.success : palette.warning;
  const toneBackground = candidate.operating_available ? colors.softSuccess : colors.softWarning;
  return <View style={styles.operatingBlock}><View style={[styles.operatingSummary, { backgroundColor: toneBackground }]}><View style={[styles.operatingDot, { backgroundColor: toneColor }]} /><Text style={[styles.operatingSummaryText, { color: toneColor }]}>{candidate.operating_available ? 'Есть готовая операционная' : 'Нет готовой операционной'}</Text></View>{!compact ? <View style={styles.roomList}>{candidate.operating_rooms.length ? candidate.operating_rooms.map((room) => <RoomStatus key={room.id} room={room} />) : <Text style={[styles.roomText, { color: colors.muted }]}>Операционные не указаны</Text>}</View> : null}</View>;
}
function RoomStatus({ room }: { room: DestinationOperatingRoom }) {
  const { colors } = useVeraTheme();
  const status = operatingRoomStatus(room.status);
  return <View style={styles.roomRow}><Text style={[styles.roomLabel, { color: colors.text }]}>{room.label}</Text><Text style={[styles.roomStatus, { color: status.color }]}>{status.label}</Text></View>;
}
async function optionalRequest<T>(path: string) { try { return (await authorizedRequest<ApiEnvelope<T>>(path)).data; } catch (error) { if (error instanceof ApiError && error.status === 404) return null; throw error; } }
function selectedHospital(destination: Destination | null) { const candidate = destination?.candidates.find((item) => item.hospital_id === destination.selected_hospital_id); return { name: candidate?.name ?? 'Выбранный сосудистый центр', address: candidate?.address ?? '' }; }
function selectedHospitalPoint(destination: Destination | null, eta: ArrivalEstimate | null) {
  const candidate = destination?.candidates.find((item) => item.hospital_id === destination.selected_hospital_id);
  const candidatePoint = toCoordinatePoint(candidate);
  if (candidatePoint && (candidatePoint.latitude !== 0 || candidatePoint.longitude !== 0)) return candidatePoint;
  const etaPoint = toCoordinatePoint({ latitude: eta?.hospital_latitude, longitude: eta?.hospital_longitude });
  return etaPoint && (etaPoint.latitude !== 0 || etaPoint.longitude !== 0) ? etaPoint : null;
}
function candidateName(candidate: DestinationCandidate) { return candidate.name || 'Сосудистый центр'; }
function candidateAddress(candidate: DestinationCandidate) { return candidate.address || 'Адрес не указан'; }
function operatingRoomStatus(status: DestinationOperatingRoom['status']) {
  if (status === 'ready') return { label: 'Готова', color: palette.success };
  if (status === 'occupied') return { label: 'Занята', color: palette.warning };
  return { label: 'На обслуживании', color: palette.danger };
}
function formatDuration(seconds: number) { return `${Math.max(1, Math.round(seconds / 60))} мин`; }
function formatTime(value: string) { return new Date(value).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); }
function formatDistance(meters: number) { return meters >= 1000 ? `${(meters / 1000).toFixed(1)} км` : `${Math.round(meters)} м`; }

const styles = StyleSheet.create({
  page: { flex: 1, minWidth: 0, minHeight: 0, direction: 'ltr' },
  toolbar: { minHeight: 64, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 10, marginBottom: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  toolbarPortrait: { minHeight: 58 },
  activeTool: { minHeight: 44, borderRadius: 10, backgroundColor: palette.primary, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 }, activeToolText: { color: palette.white, fontSize: 14, fontWeight: '600' },
  toolbarStatus: { minWidth: 0, marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 7 }, statusDot: { width: 9, height: 9, flexShrink: 0, borderRadius: 5 }, toolbarText: { flexShrink: 1, fontSize: 14 }, refreshButton: { width: 48, height: 48, flexShrink: 0, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  workspaceCard: { flex: 1, minHeight: 0, flexDirection: 'row', overflow: 'hidden', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth }, workspaceNarrow: { flexDirection: 'column' }, mapPane: { flex: 1, minHeight: 300, overflow: 'hidden' },
  legend: { position: 'absolute', left: 12, bottom: 12, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', gap: 16 }, legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 }, dot: { width: 9, height: 9, borderRadius: 5 },
  aside: { width: 360, minHeight: 0, borderLeftWidth: StyleSheet.hairlineWidth }, asideNarrow: { width: '100%', maxHeight: 340, borderLeftWidth: 0, borderTopWidth: StyleSheet.hairlineWidth }, asideHeader: { height: 56, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, asideTitle: { fontSize: 16, fontWeight: '600' }, asideCounter: { fontSize: 13 },
  asidePortrait: { maxHeight: 380 },
  panel: { flex: 1 }, panelContent: { gap: 10, paddingHorizontal: 14, paddingBottom: 14 }, panelCard: { minWidth: 0, borderRadius: 11, borderWidth: StyleSheet.hairlineWidth, padding: 15, gap: 12 }, panelTitleRow: { minWidth: 0, flexDirection: 'row', gap: 10, alignItems: 'center' }, panelTitle: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 16, fontWeight: '600' }, copy: { flexShrink: 1, fontSize: 14, lineHeight: 20 }, candidateList: { gap: 8 }, candidate: { minWidth: 0, minHeight: 58, borderRadius: 10, borderWidth: 1, padding: 12, justifyContent: 'center', gap: 4 }, candidateName: { flexShrink: 1, fontSize: 14, fontWeight: '600' }, candidateAddress: { flexShrink: 1, fontSize: 13, lineHeight: 18 }, operatingBlock: { gap: 7, marginTop: 5 }, operatingSummary: { maxWidth: '100%', alignSelf: 'flex-start', minHeight: 28, borderRadius: 8, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 6 }, operatingDot: { width: 7, height: 7, flexShrink: 0, borderRadius: 4 }, operatingSummaryText: { flexShrink: 1, fontSize: 11, fontWeight: '700' }, roomList: { gap: 5 }, roomRow: { minWidth: 0, minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, roomLabel: { flex: 1, minWidth: 0, fontSize: 12 }, roomStatus: { flexShrink: 0, fontSize: 11, fontWeight: '700' }, roomText: { fontSize: 12 }, metrics: { flexDirection: 'row', gap: 6 }, metric: { flex: 1, minWidth: 0 }, metricLabel: { fontSize: 10, textTransform: 'uppercase' }, metricValue: { flexShrink: 1, fontSize: 15, fontWeight: '600', marginTop: 3 }, freshness: { maxWidth: '100%', alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 }, action: { minHeight: 48, borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }, closeActions: { gap: 9 }, disabled: { opacity: 0.5 }, pressed: { opacity: 0.72 },
});
