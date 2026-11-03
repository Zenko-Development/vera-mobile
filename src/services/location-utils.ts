export type CoordinatePoint = {
  latitude: number;
  longitude: number;
};

export const DEFAULT_MAP_POINT: CoordinatePoint = {
  latitude: 56.8389,
  longitude: 60.6057,
};

export function isValidCoordinatePoint(value: unknown): value is CoordinatePoint {
  if (!value || typeof value !== 'object') return false;
  const { latitude, longitude } = value as Partial<CoordinatePoint>;
  return typeof latitude === 'number'
    && typeof longitude === 'number'
    && Number.isFinite(latitude)
    && Number.isFinite(longitude)
    && latitude >= -90
    && latitude <= 90
    && longitude >= -180
    && longitude <= 180;
}

export function toCoordinatePoint(value: unknown): CoordinatePoint | null {
  return isValidCoordinatePoint(value)
    ? { latitude: value.latitude, longitude: value.longitude }
    : null;
}

export function locationAvailabilityMessage(permissionGranted: boolean, servicesEnabled: boolean) {
  if (!permissionGranted) return 'Доступ к геопозиции не предоставлен';
  if (!servicesEnabled) return 'Системная служба геолокации выключена. Включите GPS и попробуйте снова.';
  return null;
}

export function shouldRequestForegroundPermission(status: string, canAskAgain: boolean, allowReprompt: boolean) {
  return status === 'undetermined' || (status === 'denied' && canAskAgain && allowReprompt);
}

export function fallbackRoutePoints(from: unknown, to: unknown): CoordinatePoint[] {
  return isValidCoordinatePoint(from) && isValidCoordinatePoint(to) ? [from, to] : [];
}
