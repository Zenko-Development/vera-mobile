import { CameraView, type BarcodeScanningResult, useCameraPermissions } from 'expo-camera';
import { Redirect, router } from 'expo-router';
import { ArrowLeft, Camera, ShieldCheck } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { errorMessage } from '@/api/client';
import { parseDeviceProvisioningPayload } from '@/api/device-provisioning';
import { AppText as Text } from '@/components/app-text';
import { Button, Card, ErrorBanner, LoadingScreen } from '@/components/vera-ui';
import { useSession } from '@/session/session-provider';
import { palette, useVeraTheme } from '@/theme/vera-theme';

export default function ScanDeviceScreen() {
  const { colors } = useVeraTheme();
  const { width, height } = useWindowDimensions();
  const { ready, serverConfigured, session, configure } = useSession();
  const [permission, requestPermission] = useCameraPermissions();
  const [paused, setPaused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handlingScan = useRef(false);
  const landscape = width > height;
  const scanSize = Math.round(Math.min(380, Math.max(180, landscape ? height - 220 : width * 0.55)));

  if (!ready) return <LoadingScreen label="Готовим камеру…" />;
  if (session) return <Redirect href="/home" />;
  if (!serverConfigured) return <Redirect href="/server" />;
  if (!permission) return <LoadingScreen label="Готовим камеру…" />;

  async function handleBarcodeScanned(result: BarcodeScanningResult) {
    if (handlingScan.current || paused || result.type !== 'qr') return;
    handlingScan.current = true;
    setPaused(true);
    setSaving(true);
    setError(null);
    try {
      const provisioning = parseDeviceProvisioningPayload(result.data);
      await configure({
        deviceId: provisioning.device_id,
        authSecret: provisioning.auth_secret,
      });
      router.replace('/login');
    } catch (caught) {
      setError(errorMessage(caught, 'Не удалось прочитать QR-код настройки.'));
    } finally {
      setSaving(false);
      handlingScan.current = false;
    }
  }

  function scanAgain() {
    setError(null);
    setPaused(false);
  }

  async function askForPermission() {
    setError(null);
    try {
      await requestPermission();
    } catch (caught) {
      setError(errorMessage(caught, 'Не удалось запросить доступ к камере.'));
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom', 'left', 'right']}>
      <View style={[styles.page, !landscape && styles.pagePortrait, landscape && styles.pageLandscape]}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={() => router.back()} style={[styles.backButton, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
            <ArrowLeft size={23} color={colors.text} />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: colors.text }]}>Подключение планшета</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>Наведите камеру на QR-код администратора</Text>
          </View>
          <View style={[styles.securityIcon, { backgroundColor: colors.softSuccess }]}>
            <ShieldCheck size={24} color={palette.success} />
          </View>
        </View>

        {!permission.granted ? (
          <Card style={styles.permissionCard}>
            <View style={[styles.permissionIcon, { backgroundColor: colors.softPrimary }]}>
              <Camera size={34} color={palette.primaryStrong} />
            </View>
            <Text style={[styles.permissionTitle, { color: colors.text }]}>Разрешите доступ к камере</Text>
            <Text style={[styles.permissionText, { color: colors.muted }]}>Камера используется только для чтения QR-кода настройки. Приложение не делает и не сохраняет фотографии.</Text>
            <ErrorBanner message={error} />
            {permission.canAskAgain ? (
              <Button title="Разрешить камеру" onPress={() => void askForPermission()} />
            ) : Platform.OS === 'web' ? (
              <Button title="Вернуться к настройке" onPress={() => router.back()} />
            ) : (
              <Button title="Открыть настройки устройства" icon={{ ios: 'gearshape.fill', android: 'settings' }} onPress={() => void Linking.openSettings()} />
            )}
          </Card>
        ) : (
          <View style={[styles.scannerCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.cameraFrame, landscape && styles.cameraFrameLandscape]}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={paused ? undefined : (result) => void handleBarcodeScanned(result)}
                onMountError={() => {
                  setPaused(true);
                  setError('Не удалось запустить камеру. Проверьте разрешение и попробуйте снова.');
                }}
              />
              <View pointerEvents="none" style={styles.cameraShade}>
                <View style={[styles.scanGuide, { width: scanSize, height: scanSize }]}>
                  <View style={[styles.scanCorner, styles.scanCornerTopLeft]} />
                  <View style={[styles.scanCorner, styles.scanCornerTopRight]} />
                  <View style={[styles.scanCorner, styles.scanCornerBottomLeft]} />
                  <View style={[styles.scanCorner, styles.scanCornerBottomRight]} />
                </View>
              </View>
              <View style={styles.cameraHint} pointerEvents="none">
                <Text style={styles.cameraHintText}>{saving ? 'Сохраняем подключение…' : 'QR-код должен полностью попасть в рамку'}</Text>
              </View>
            </View>
            <View style={styles.scannerFooter}>
              <View style={styles.safeNote}>
                <ShieldCheck size={18} color={palette.success} />
                <Text style={[styles.safeNoteText, { color: colors.muted }]}>ID и секрет сразу сохраняются в защищённом хранилище планшета.</Text>
              </View>
              <ErrorBanner message={error} />
              {error ? <Button title="Сканировать снова" variant="secondary" onPress={scanAgain} /> : null}
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  page: { flex: 1, width: '100%', minWidth: 0, padding: 24, gap: 20, direction: 'ltr' },
  pagePortrait: { paddingHorizontal: 16, paddingVertical: 18, gap: 16 },
  pageLandscape: { paddingHorizontal: 16, paddingVertical: 14, gap: 14 },
  header: { minWidth: 0, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { width: 52, height: 52, flexShrink: 0, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, minWidth: 0, gap: 3 },
  title: { flexShrink: 1, fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { flexShrink: 1, fontSize: 15, lineHeight: 21 },
  securityIcon: { width: 48, height: 48, flexShrink: 0, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  messageCard: { width: '100%', maxWidth: 580, alignSelf: 'center', marginTop: 60 },
  permissionCard: { width: '100%', maxWidth: 580, alignSelf: 'center', marginTop: 40, alignItems: 'center', padding: 30 },
  permissionIcon: { width: 72, height: 72, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  permissionTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', textAlign: 'center' },
  permissionText: { maxWidth: 460, fontSize: 15, lineHeight: 22, textAlign: 'center', marginBottom: 6 },
  scannerCard: { flex: 1, minHeight: 0, overflow: 'hidden', borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  cameraFrame: { flex: 1, minHeight: 320, overflow: 'hidden', backgroundColor: '#050505' },
  cameraFrameLandscape: { minHeight: 0 },
  cameraShade: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.12)' },
  scanGuide: { position: 'relative' },
  scanCorner: { position: 'absolute', width: 52, height: 52, borderColor: palette.primary },
  scanCornerTopLeft: { top: 0, left: 0, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 22 },
  scanCornerTopRight: { top: 0, right: 0, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 22 },
  scanCornerBottomLeft: { bottom: 0, left: 0, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 22 },
  scanCornerBottomRight: { right: 0, bottom: 0, borderRightWidth: 5, borderBottomWidth: 5, borderBottomRightRadius: 22 },
  cameraHint: { position: 'absolute', left: 20, right: 20, bottom: 20, alignItems: 'center' },
  cameraHintText: { overflow: 'hidden', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: 'rgba(0,0,0,0.72)', color: '#FFFFFF', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  scannerFooter: { padding: 18, gap: 12 },
  safeNote: { minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  safeNoteText: { minWidth: 0, flexShrink: 1, fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
