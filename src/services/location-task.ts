import Constants from 'expo-constants';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Alert, Platform } from 'react-native';

import { ApiError, authorizedRequest, errorMessage } from '@/api/client';
import { debugLog } from '@/api/debug';
import { readSecureJson, storageKeys, writeSecureJson } from '@/api/storage';
import type { ApiEnvelope, TrackingPolicy } from '@/api/types';
import { isValidCoordinatePoint, locationAvailabilityMessage, shouldRequestForegroundPermission } from '@/services/location-utils';

export const LOCATION_TASK = 'vera-active-call-location';

type LocationTaskData = { locations: Location.LocationObject[] };
type LocationIssueKind = 'accuracy' | 'background' | 'permission' | 'service';
type LocationIssueListener = (message: string | null) => void;
type LastLocationSubmission = { callId: string; capturedAt: number };
type LastDeviceLocationSubmission = { capturedAt: number };

const locationIssues = new Map<LocationIssueKind, string>();
const locationIssueListeners = new Set<LocationIssueListener>();
let foregroundSubscription: Location.LocationSubscription | null = null;
let webLocationWatchId: number | null = null;
let foregroundSendInFlight = false;
let lastForegroundAttemptAt = 0;
let activePolicySignature: string | null = null;
let locationSubmissionQueue: Promise<void> = Promise.resolve();
let trackingOperationQueue: Promise<void> = Promise.resolve();
let backgroundPermissionPrompted = false;
let currentLocationRequest: Promise<Location.LocationObject> | null = null;

function publishIssues() {
  const message = locationIssues.size ? [...locationIssues.values()].join(' ') : null;
  locationIssueListeners.forEach((listener) => listener(message));
}

function setIssue(kind: LocationIssueKind, message: string | null) {
  const previous = locationIssues.get(kind) ?? null;
  if (previous === message) return;
  if (message) locationIssues.set(kind, message);
  else locationIssues.delete(kind);
  debugLog('GPS', message ? `issue: ${kind}` : `issue cleared: ${kind}`, message ? { message } : undefined, message ? 'warn' : 'info');
  publishIssues();
}

function reportLocationError(error: unknown, fallback: string) {
  const message = errorMessage(error, fallback);
  if (locationIssues.get('accuracy') === message) return;
  setIssue('service', message);
}

export function subscribeToLocationIssue(listener: LocationIssueListener) {
  locationIssueListeners.add(listener);
  listener(locationIssues.size ? [...locationIssues.values()].join(' ') : null);
  return () => { locationIssueListeners.delete(listener); };
}

function submitLocation(location: Location.LocationObject) {
  const result = locationSubmissionQueue.then(
    () => submitLocationNow(location),
    () => submitLocationNow(location),
  );
  locationSubmissionQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function submitLocationNow(location: Location.LocationObject) {
  if (!isValidLocation(location)) {
    const message = 'GPS вернул некорректные координаты. Точка не использована.';
    setIssue('service', message);
    throw new Error(message);
  }
  const [callId, policy] = await Promise.all([
    readSecureJson<string>(storageKeys.activeCallId),
    readSecureJson<TrackingPolicy>(storageKeys.trackingPolicy),
  ]);
  const accuracy = location.coords.accuracy;
  if (accuracy === null || !Number.isFinite(accuracy) || accuracy < 0) {
    const message = 'GPS не сообщил точность координат. Точка не отправлена.';
    setIssue('accuracy', message);
    throw new Error(message);
  }
  const maxAccuracy = policy?.max_accuracy_meters ?? 100;
  if (accuracy > maxAccuracy) {
    const message = `Точность GPS ${Math.round(accuracy)} м хуже допустимых ${maxAccuracy} м. Переместитесь в место с лучшим сигналом.`;
    setIssue('accuracy', message);
    throw new Error(message);
  }
  setIssue('accuracy', null);

  const submissions = [submitDeviceLocation(location, policy)];
  if (callId) submissions.push(submitActiveCallLocation(location, policy, callId));
  const results = await Promise.allSettled(submissions);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed?.status === 'rejected') throw failed.reason;
  setIssue('service', null);
  debugLog('GPS', 'point processed successfully', {
    call_id: callId,
    streams: callId ? ['device', 'active_call'] : ['device'],
    coordinates: '[REDACTED]',
  });
  return true;
}

async function submitDeviceLocation(location: Location.LocationObject, policy: TrackingPolicy | null) {
  const capturedAt = location.timestamp;
  const interval = (policy?.device_location_interval_seconds ?? 30) * 1000;
  const lastSubmission = await readSecureJson<LastDeviceLocationSubmission>(storageKeys.lastDeviceLocationSubmission);
  if (lastSubmission && capturedAt - lastSubmission.capturedAt < interval) {
    debugLog('GPS', 'device point skipped: server interval has not elapsed', {
      interval_ms: interval,
      elapsed_ms: capturedAt - lastSubmission.capturedAt,
      coordinates: '[REDACTED]',
    });
    return;
  }

  try {
    debugLog('GPS', 'uploading device point', {
      endpoint: '/device-access/location',
      fields: ['latitude', 'longitude', 'accuracy_meters', 'captured_at'],
      coordinates: '[REDACTED]',
      accuracy_meters: location.coords.accuracy,
      captured_at: new Date(capturedAt).toISOString(),
    });
    await authorizedRequest<ApiEnvelope<unknown>>('/device-access/location', {
      method: 'POST',
      idempotent: true,
      body: locationBody(location),
    });
  } catch (error) {
    if (!(error instanceof ApiError && (error.status === 409 || error.status === 429))) throw error;
    debugLog('GPS', `device point rejected with ${error.status}; next sample will use a new idempotency key`, undefined, 'warn');
  }
  await writeSecureJson(storageKeys.lastDeviceLocationSubmission, { capturedAt } satisfies LastDeviceLocationSubmission);
}

async function submitActiveCallLocation(location: Location.LocationObject, policy: TrackingPolicy | null, callId: string) {
  const capturedAt = location.timestamp;
  const interval = (policy?.active_call_interval_seconds ?? 15) * 1000;
  const lastSubmission = await readSecureJson<LastLocationSubmission>(storageKeys.lastLocationSubmission);
  if (lastSubmission?.callId === callId && capturedAt - lastSubmission.capturedAt < interval) {
    debugLog('GPS', 'active-call point skipped: server interval has not elapsed', {
      call_id: callId,
      interval_ms: interval,
      elapsed_ms: capturedAt - lastSubmission.capturedAt,
      coordinates: '[REDACTED]',
    });
    return;
  }

  try {
    debugLog('GPS', 'uploading point', {
      call_id: callId,
      endpoint: `/emergency-calls/${callId}/locations`,
      fields: ['latitude', 'longitude', 'accuracy_meters', 'captured_at'],
      coordinates: '[REDACTED]',
      accuracy_meters: location.coords.accuracy,
      captured_at: new Date(location.timestamp).toISOString(),
    });
    await authorizedRequest<ApiEnvelope<unknown>>(
      `/emergency-calls/${callId}/locations`,
      {
        method: 'POST',
        idempotent: true,
        body: locationBody(location),
      },
    );
  } catch (error) {
    // A 429 means the server already has a newer-enough point for this call.
    if (!(error instanceof ApiError && error.status === 429)) throw error;
    debugLog('GPS', 'server returned 429; recent accepted point is kept', { call_id: callId }, 'warn');
  }
  await writeSecureJson(storageKeys.lastLocationSubmission, { callId, capturedAt } satisfies LastLocationSubmission);
}

function locationBody(location: Location.LocationObject) {
  return JSON.stringify({
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    accuracy_meters: location.coords.accuracy,
    captured_at: new Date(location.timestamp).toISOString(),
  });
}

if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(LOCATION_TASK)) {
  TaskManager.defineTask<LocationTaskData>(LOCATION_TASK, async ({ data, error }) => {
    if (error) {
      setIssue('service', `Не удалось получить фоновую геопозицию: ${error.message}`);
      return;
    }
    if (!data?.locations?.length) return;
    debugLog('GPS', 'background task received locations', { count: data.locations.length });
    for (const location of data.locations) {
      try {
        await submitLocation(location);
      } catch (caught) {
        reportLocationError(caught, 'Не удалось передать геопозицию');
      }
    }
  });
}

async function startForegroundTracking(policy: TrackingPolicy, hasActiveCall: boolean) {
  const interval = trackingIntervalSeconds(policy, hasActiveCall) * 1000;
  if (Platform.OS === 'web') {
    const geolocation = browserGeolocation();
    if (!geolocation) throw new Error(browserLocationSupportError() ?? 'Браузер не поддерживает геолокацию.');
    webLocationWatchId = geolocation.watchPosition(
      (position) => handleForegroundLocation(toLocationObject(position), interval),
      reportBrowserLocationError,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    activePolicySignature = policySignature(policy, hasActiveCall);
    debugLog('GPS', 'browser geolocation watcher started', { interval_seconds: interval / 1000, active_call: hasActiveCall });
    return;
  }
  foregroundSubscription = await Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.High,
      timeInterval: interval,
      distanceInterval: 0,
    },
    (location) => {
      if (!isValidLocation(location)) {
        setIssue('service', 'GPS вернул некорректные координаты. Ожидаем следующую точку.');
        return;
      }
      handleForegroundLocation(location, interval);
    },
    (message) => setIssue('service', `Не удалось получить геопозицию: ${message}`),
  );
  activePolicySignature = policySignature(policy, hasActiveCall);
  debugLog('GPS', 'foreground watcher started', { interval_seconds: interval / 1000, active_call: hasActiveCall });
}

function handleForegroundLocation(location: Location.LocationObject, interval: number) {
  const now = Date.now();
  if (foregroundSendInFlight || now - lastForegroundAttemptAt < interval) return;
  lastForegroundAttemptAt = now;
  foregroundSendInFlight = true;
  void submitLocation(location)
    .catch((caught) => reportLocationError(caught, 'Не удалось передать геопозицию'))
    .finally(() => { foregroundSendInFlight = false; });
}

function withTrackingOperation<T>(operation: () => Promise<T>) {
  const result = trackingOperationQueue.then(operation, operation);
  trackingOperationQueue = result.then(() => undefined, () => undefined);
  return result;
}

export function startBackgroundTracking(policy: TrackingPolicy, hasActiveCall: boolean) {
  return withTrackingOperation(() => startTracking(policy, hasActiveCall));
}

async function startTracking(policy: TrackingPolicy, hasActiveCall: boolean) {
  const intervalSeconds = trackingIntervalSeconds(policy, hasActiveCall);
  debugLog('GPS', 'tracking start requested', {
    platform: Platform.OS,
    interval_seconds: intervalSeconds,
    device_location_interval_seconds: policy.device_location_interval_seconds ?? 30,
    active_call_interval_seconds: policy.active_call_interval_seconds,
    active_call: hasActiveCall,
    max_accuracy_meters: policy.max_accuracy_meters,
  });
  const signature = policySignature(policy, hasActiveCall);
  if (activePolicySignature === signature) {
    if (foregroundSubscription) return true;
    if (canUseBackgroundLocation() && await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) return true;
  }

  await stopTrackingResources();
  if (Platform.OS === 'web') {
    const supportError = browserLocationSupportError();
    if (supportError) {
      setIssue('permission', supportError);
      return false;
    }
    try {
      const initialLocation = await getBrowserCurrentPosition();
      setIssue('permission', null);
      await submitLocation(initialLocation);
    } catch (caught) {
      reportBrowserLocationError(caught);
      return false;
    }
    await startForegroundTracking(policy, hasActiveCall);
    setIssue('background', 'В браузере GPS передаётся только пока вкладка приложения активна.');
    debugLog('GPS', 'tracking mode selected', { mode: 'web foreground' });
    return true;
  }

  const foreground = await requestForegroundPermission(false);
  debugLog('GPS', 'foreground permission result', { granted: foreground.granted, status: foreground.status });
  if (!foreground.granted) {
    setIssue('permission', 'Разрешите доступ к геопозиции для передачи позиции планшета.');
    return false;
  }
  setIssue('permission', null);

  const servicesEnabled = await Location.hasServicesEnabledAsync();
  const availabilityIssue = locationAvailabilityMessage(true, servicesEnabled);
  if (availabilityIssue) {
    setIssue('service', availabilityIssue);
    return false;
  }

  try {
    const initialLocation = await getCurrentLocationWithTimeout();
    await submitLocation(initialLocation);
  } catch (caught) {
    reportLocationError(caught, 'Не удалось отправить начальную GPS-точку');
  }

  if (canUseBackgroundLocation()) {
    try {
      const available = await Location.isBackgroundLocationAvailableAsync();
      debugLog('GPS', 'background tracking availability', { available });
      if (available) {
        let background = await Location.getBackgroundPermissionsAsync();
        if (!background.granted && !backgroundPermissionPrompted) {
          backgroundPermissionPrompted = true;
          const shouldOpenSettings = await explainBackgroundLocationPermission();
          if (shouldOpenSettings) background = await Location.requestBackgroundPermissionsAsync();
        }
        debugLog('GPS', 'background permission result', { granted: background.granted, status: background.status });
        if (background.granted) {
          await Location.startLocationUpdatesAsync(LOCATION_TASK, {
            accuracy: Location.Accuracy.High,
            timeInterval: intervalSeconds * 1000,
            distanceInterval: 5,
            deferredUpdatesInterval: intervalSeconds * 1000,
            activityType: Location.ActivityType.AutomotiveNavigation,
            pausesUpdatesAutomatically: false,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
              notificationTitle: 'Вера · активная смена',
              notificationBody: hasActiveCall
                ? 'Геопозиция передаётся для маршрута активного вызова'
                : 'Геопозиция планшета передаётся диспетчерской системе',
              notificationColor: '#33BBFF',
              killServiceOnDestroy: false,
            },
          });
          activePolicySignature = signature;
          setIssue('background', null);
          debugLog('GPS', 'tracking mode selected', { mode: 'native background' });
          return true;
        }
      }
    } catch (caught) {
      reportLocationError(caught, 'Фоновая геолокация недоступна');
      debugLog('GPS', 'background tracking failed; using foreground fallback', {
        message: errorMessage(caught, 'Unknown error'),
      }, 'warn');
    }
  }

  await startForegroundTracking(policy, hasActiveCall);
  setIssue('background', isExpoGo()
    ? 'В Expo Go GPS передаётся только при открытом приложении. Для фоновой передачи используйте development build.'
    : 'Фоновый доступ к геопозиции отключён. GPS передаётся только при открытом приложении.');
  debugLog('GPS', 'tracking mode selected', { mode: 'native foreground fallback' }, 'warn');
  return true;
}

function explainBackgroundLocationPermission() {
  return new Promise<boolean>((resolve) => {
    Alert.alert(
      'Разрешите GPS в фоне',
      'На следующем экране Android выберите «Разрешить всегда». Это нужно, чтобы диспетчер видел машину во время активной смены, даже когда открыт другой экран.',
      [
        { text: 'Не сейчас', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Открыть настройки', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

export function stopBackgroundTracking() {
  return withTrackingOperation(stopTrackingResources);
}

async function stopTrackingResources() {
  debugLog('GPS', 'tracking stop requested');
  foregroundSubscription?.remove();
  foregroundSubscription = null;
  if (webLocationWatchId !== null) browserGeolocation()?.clearWatch(webLocationWatchId);
  webLocationWatchId = null;
  foregroundSendInFlight = false;
  lastForegroundAttemptAt = 0;
  activePolicySignature = null;

  if (canUseBackgroundLocation()) {
    try {
      if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
        await Location.stopLocationUpdatesAsync(LOCATION_TASK);
      }
    } catch (caught) {
      debugLog('GPS', 'background task cleanup failed', {
        message: errorMessage(caught, 'Unknown error'),
      }, 'warn');
    }
  }
  locationIssues.clear();
  publishIssues();
  debugLog('GPS', 'tracking stopped');
}

export function sendCurrentLocation() {
  if (!currentLocationRequest) {
    currentLocationRequest = sendCurrentLocationNow().finally(() => {
      currentLocationRequest = null;
    });
  }
  return currentLocationRequest;
}

async function sendCurrentLocationNow() {
  debugLog('GPS', 'one-time current location requested');
  if (Platform.OS === 'web') {
    const supportError = browserLocationSupportError();
    if (supportError) {
      setIssue('permission', supportError);
      throw new Error(supportError);
    }
    try {
      const location = await getBrowserCurrentPosition();
      setIssue('permission', null);
      try {
        await submitLocation(location);
      } catch (caught) {
        reportLocationError(caught, 'Не удалось передать геопозицию');
      }
      return location;
    } catch (caught) {
      const message = reportBrowserLocationError(caught);
      throw new Error(message);
    }
  }
  const permission = await requestForegroundPermission(true);
  if (!permission.granted) {
    const message = 'Доступ к геопозиции не предоставлен';
    setIssue('permission', message);
    throw new Error(message);
  }
  setIssue('permission', null);
  const servicesEnabled = await Location.hasServicesEnabledAsync();
  const availabilityIssue = locationAvailabilityMessage(true, servicesEnabled);
  if (availabilityIssue) {
    setIssue('service', availabilityIssue);
    throw new Error(availabilityIssue);
  }
  const location = await getCurrentLocationWithTimeout();
  try {
    await submitLocation(location);
  } catch (caught) {
    reportLocationError(caught, 'Не удалось передать геопозицию');
  }
  return location;
}

async function requestForegroundPermission(allowReprompt: boolean) {
  let permission = await Location.getForegroundPermissionsAsync();
  const shouldRequest = shouldRequestForegroundPermission(permission.status, permission.canAskAgain, allowReprompt);
  if (shouldRequest) permission = await Location.requestForegroundPermissionsAsync();
  return permission;
}

async function getCurrentLocationWithTimeout(timeoutMs = 20_000) {
  const lastKnown = await Location.getLastKnownPositionAsync({
    maxAge: 60_000,
    requiredAccuracy: 500,
  }).catch(() => null);
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Истекло время ожидания GPS. Проверьте системную службу геолокации.')), timeoutMs);
      }),
    ]);
  } catch (caught) {
    if (lastKnown && isValidLocation(lastKnown)) {
      debugLog('GPS', 'current position unavailable; using recent last-known position', {
        age_ms: Date.now() - lastKnown.timestamp,
        coordinates: '[REDACTED]',
      }, 'warn');
      return lastKnown;
    }
    throw caught;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

function browserGeolocation() {
  if (typeof navigator === 'undefined') return null;
  return navigator.geolocation ?? null;
}

function browserLocationSupportError() {
  if (typeof window === 'undefined') return 'Геолокация недоступна до загрузки страницы.';
  if (window.isSecureContext === false) return 'Веб-геолокация доступна только через HTTPS или localhost.';
  if (!browserGeolocation()) return 'Этот браузер не поддерживает определение геопозиции.';
  return null;
}

function getBrowserCurrentPosition() {
  return new Promise<Location.LocationObject>((resolve, reject) => {
    const geolocation = browserGeolocation();
    if (!geolocation) {
      reject(new Error(browserLocationSupportError() ?? 'Браузер не поддерживает геолокацию.'));
      return;
    }
    geolocation.getCurrentPosition(
      (position) => resolve(toLocationObject(position)),
      reject,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  });
}

function toLocationObject(position: GeolocationPosition): Location.LocationObject {
  return {
    coords: {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      altitude: position.coords.altitude,
      accuracy: position.coords.accuracy,
      altitudeAccuracy: position.coords.altitudeAccuracy,
      heading: position.coords.heading,
      speed: position.coords.speed,
    },
    timestamp: position.timestamp,
  };
}

function reportBrowserLocationError(error: unknown) {
  const code = typeof error === 'object' && error && 'code' in error ? Number(error.code) : 0;
  const message = code === 1
    ? 'Доступ к геопозиции запрещён. Разрешите его в настройках сайта и обновите страницу.'
    : code === 2
      ? 'Браузер не смог определить геопозицию устройства.'
      : code === 3
        ? 'Истекло время ожидания геопозиции. Проверьте системную службу геолокации.'
        : error instanceof Error
          ? error.message
          : 'Не удалось определить геопозицию в браузере.';
  setIssue(code === 1 ? 'permission' : 'service', message);
  debugLog('GPS', 'browser geolocation error', { code, message }, 'error');
  return message;
}

function trackingIntervalSeconds(policy: TrackingPolicy, hasActiveCall: boolean) {
  const deviceInterval = policy.device_location_interval_seconds ?? 30;
  return hasActiveCall ? Math.min(deviceInterval, policy.active_call_interval_seconds) : deviceInterval;
}

function policySignature(policy: TrackingPolicy, hasActiveCall: boolean) {
  return `${policy.active_call_interval_seconds}:${policy.device_location_interval_seconds ?? 30}:${policy.max_accuracy_meters}:${policy.updated_at}:${hasActiveCall}`;
}

function isValidLocation(location: Location.LocationObject) {
  return isValidCoordinatePoint(location.coords)
    && Number.isFinite(location.timestamp)
    && location.timestamp > 0;
}

function isExpoGo() {
  return Platform.OS !== 'web' && Constants.expoGoConfig !== null;
}

function canUseBackgroundLocation() {
  return Platform.OS !== 'web' && !isExpoGo();
}
