import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { debugLog } from '@/api/debug';
import { buildRouteMapHtml, type MapPoint } from '@/components/route-map-html';

function handleMapMessage(event: WebViewMessageEvent) {
  try {
    const message = JSON.parse(event.nativeEvent.data) as { event?: string; details?: unknown; level?: 'info' | 'warn' | 'error' };
    debugLog('MAP', message.event ?? 'WebView event', message.details, message.level ?? 'info');
  } catch {
    debugLog('MAP', 'WebView message', { message: event.nativeEvent.data });
  }
}

export function RouteMap({ vehicle, hospital, dark }: { vehicle: MapPoint | null; hospital: MapPoint | null; dark: boolean }) {
  return (
    <WebView
      originWhitelist={['*']}
      source={{ html: buildRouteMapHtml({ vehicle, hospital, dark }) }}
      style={{ flex: 1, backgroundColor: dark ? '#060606' : '#E9ECEF' }}
      onMessage={handleMapMessage}
      javaScriptEnabled
      domStorageEnabled
      cacheEnabled
      androidLayerType="hardware"
      overScrollMode="never"
      setSupportMultipleWindows={false}
      bounces={false}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
    />
  );
}
