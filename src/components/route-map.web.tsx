import { createElement } from 'react';

import { buildRouteMapHtml, type MapPoint } from '@/components/route-map-html';

export function RouteMap({ vehicle, hospital, dark }: { vehicle: MapPoint | null; hospital: MapPoint | null; dark: boolean }) {
  return createElement('iframe', {
    title: 'Маршрут до больницы',
    srcDoc: buildRouteMapHtml({ vehicle, hospital, dark }),
    style: { width: '100%', height: '100%', border: 0, display: 'block', background: dark ? '#0B0B0B' : '#F4F4F4' },
    allow: 'geolocation',
  });
}
