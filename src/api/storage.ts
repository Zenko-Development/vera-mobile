import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const storageKeys = {
  serverUrl: 'vera.server-url',
  credentials: 'vera.device.credentials',
  session: 'vera.device.session',
  activeCallId: 'vera.active-call-id',
  lastRunId: 'vera.last-run-id',
  trackingPolicy: 'vera.tracking-policy',
  lastLocationSubmission: 'vera.last-location-submission',
  lastDeviceLocationSubmission: 'vera.last-device-location-submission',
  idempotencyOutbox: 'vera.idempotency-outbox',
  callHistory: 'vera.call-history',
  geocodingCache: 'vera.geocoding-cache',
};

// SecureStore is native-only. The web build is a foreground compatibility mode:
// credentials and shift data survive reloads, but never leave the current tab.
const webMemoryStorage = new Map<string, string>();

function isWeb() {
  return Platform.OS === 'web';
}

function webStorage(key: string) {
  if (!isWeb()) return null;
  try {
    return globalThis.sessionStorage;
  } catch {
    return null;
  }
}

function readWebValue(key: string) {
  try {
    const storage = webStorage(key);
    if (key === storageKeys.credentials) {
      const legacyValue = globalThis.localStorage?.getItem(key);
      if (legacyValue && !storage?.getItem(key)) storage?.setItem(key, legacyValue);
      globalThis.localStorage?.removeItem(key);
    }
    return storage?.getItem(key) ?? webMemoryStorage.get(key) ?? null;
  } catch {
    return webMemoryStorage.get(key) ?? null;
  }
}

function writeWebValue(key: string, value: string) {
  webMemoryStorage.set(key, value);
  try {
    if (key === storageKeys.credentials) globalThis.localStorage?.removeItem(key);
    webStorage(key)?.setItem(key, value);
  } catch { /* Private mode may deny browser storage. */ }
}

function removeWebValue(key: string) {
  webMemoryStorage.delete(key);
  try {
    webStorage(key)?.removeItem(key);
    globalThis.localStorage?.removeItem(key);
  } catch { /* Keep local cleanup best-effort. */ }
}

export async function readSecureJson<T>(key: string): Promise<T | null> {
  const value = isWeb() ? readWebValue(key) : await SecureStore.getItemAsync(key);
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    await removeSecure(key);
    return null;
  }
}

export async function writeSecureJson(key: string, value: unknown) {
  const serialized = JSON.stringify(value);
  if (isWeb()) {
    writeWebValue(key, serialized);
    return;
  }
  await SecureStore.setItemAsync(key, serialized, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function removeSecure(key: string) {
  if (isWeb()) {
    removeWebValue(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
