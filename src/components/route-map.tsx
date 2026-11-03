import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { debugLog } from '@/api/debug';
import { buildRouteMapHtml, type MapPoint } from '@/components/route-map-html';

function handleMapMessage(event: WebViewMessageEvent) {
  try {
    const message = JSON.parse(event.nativeEvent.data) as {
      event?: string;
      details?: unknown;
      level?: 'info' | 'warn' | 'error';
    };
    debugLog('MAP', message.event ?? 'WebView event', message.details, message.level ?? 'info');
  } catch {
    debugLog('MAP', 'WebView message', { message: event.nativeEvent.data });
  }
}

export function RouteMap({ vehicle, hospital, dark }: { vehicle: MapPoint | null; hospital: MapPoint | null; dark: boolean }) {
  const html = useMemo(
    () => buildRouteMapHtml({ vehicle, hospital, dark }),
    [dark, hospital, vehicle],
  );
  const source = useMemo(() => ({ html }), [html]);

  return (
    <WebView
      accessibilityLabel="Карта маршрута"
      bounces={false}
      cacheEnabled
      domStorageEnabled
      javaScriptEnabled
      onError={(event) => debugLog('MAP', 'WebView load error', {
        code: event.nativeEvent.code,
        description: event.nativeEvent.description,
      }, 'error')}
      onMessage={handleMapMessage}
      originWhitelist={['*']}
      overScrollMode="never"
      setSupportMultipleWindows={false}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      source={source}
      style={[styles.map, { backgroundColor: dark ? '#0B0B0B' : '#F4F4F4' }]}
    />
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', height: '100%' },
});
