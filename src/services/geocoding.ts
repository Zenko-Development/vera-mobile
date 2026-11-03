import { Platform } from 'react-native';

import { debugLog, describeHeaders, describeRequest, nextRequestId } from '@/api/debug';
import { readSecureJson, storageKeys, writeSecureJson } from '@/api/storage';
import type { MapPoint } from '@/components/route-map-html';

type GeocodingCacheEntry = {
  point: MapPoint | null;
  storedAt: number;
};

type GeocodingCache = Record<string, GeocodingCacheEntry>;

const DEFAULT_GEOCODING_URL = 'https://nominatim.openstreetmap.org';
const GEOCODING_USER_AGENT = 'VeraMobile/1.0';
const MIN_REQUEST_INTERVAL_MS = 1_100;
const SUCCESS_CACHE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const MISS_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 24;
const REQUEST_TIMEOUT_MS = 12_000;

const inFlight = new Map<string, Promise<MapPoint | null>>();
let requestQueue: Promise<void> = Promise.resolve();
let cachePromise: Promise<GeocodingCache> | null = null;
let lastRequestStartedAt = 0;

export function geocodeHospital(address: string, name: string): Promise<MapPoint | null> {
  const normalizedAddress = address.trim().replace(/\s+/g, ' ');
  const queries = [...new Set([
    normalizedAddress,
    `${name}, ${normalizedAddress}`.trim().replace(/\s+/g, ' '),
  ].filter(Boolean))];
  // Version the key so devices do not keep using misses cached by the old
  // single-query strategy after receiving an application update.
  const cacheKey = `v2:${queries.join('|')}`.toLocaleLowerCase('ru-RU');
  const pending = inFlight.get(cacheKey);
  if (pending) {
    debugLog('MAP', 'geocoding request deduplicated');
    return pending;
  }

  const operation = resolveGeocode(cacheKey, queries).finally(() => {
    inFlight.delete(cacheKey);
  });
  inFlight.set(cacheKey, operation);
  return operation;
}

async function resolveGeocode(cacheKey: string, queries: string[]) {
  const cache = await loadCache();
  const cached = cache[cacheKey];
  const cacheTtl = cached?.point ? SUCCESS_CACHE_TTL_MS : MISS_CACHE_TTL_MS;
  if (cached && Date.now() - cached.storedAt < cacheTtl) {
    debugLog('MAP', 'geocoding cache hit', { coordinates_present: Boolean(cached.point) });
    return cached.point;
  }

  return enqueue(async () => {
    const cachedAfterWait = cache[cacheKey];
    const ttlAfterWait = cachedAfterWait?.point ? SUCCESS_CACHE_TTL_MS : MISS_CACHE_TTL_MS;
    if (cachedAfterWait && Date.now() - cachedAfterWait.storedAt < ttlAfterWait) return cachedAfterWait.point;

    for (const query of queries) {
      const point = await requestGeocode(query);
      if (point) {
        await remember(cache, cacheKey, point);
        return point;
      }
    }

    await remember(cache, cacheKey, null);
    return null;
  });
}

async function requestGeocode(query: string): Promise<MapPoint | null> {
  const waitMs = Math.max(0, MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequestStartedAt));
  if (waitMs) await delay(waitMs);
  lastRequestStartedAt = Date.now();

  const url = geocodingUrl(query);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Language': 'ru',
  };
  // Browsers identify the app with Referer and do not allow overriding
  // User-Agent. Native fetch permits an explicit application identifier.
  if (Platform.OS !== 'web') headers['User-Agent'] = GEOCODING_USER_AGENT;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const options: RequestInit = { method: 'GET', headers, signal: controller.signal };
  const requestId = nextRequestId();
  const startedAt = Date.now();
  debugLog('MAP', `${requestId} → geocoding request`, describeRequest(url, options));

  try {
    const response = await fetch(url, options);
    const body = await response.text();
    if (!response.ok) {
      debugLog('MAP', `${requestId} ← geocoding unavailable`, {
        status: response.status,
        status_text: response.statusText,
        duration_ms: Date.now() - startedAt,
        response_headers: describeHeaders(response.headers),
        response_body: body.slice(0, 200),
      }, 'warn');
      return null;
    }

    const items = JSON.parse(body) as { lat?: string; lon?: string }[];
    const latitude = Number(items[0]?.lat);
    const longitude = Number(items[0]?.lon);
    const point = validCoordinates(latitude, longitude) ? { latitude, longitude } : null;
    debugLog('MAP', `${requestId} ← geocoding response`, {
      status: response.status,
      duration_ms: Date.now() - startedAt,
      result_found: Boolean(point),
      coordinates: point,
    });
    return point;
  } catch (error) {
    debugLog('MAP', `${requestId} ✕ geocoding network/runtime error`, {
      duration_ms: Date.now() - startedAt,
      name: error instanceof Error ? error.name : typeof error,
      message: error instanceof Error ? error.message : 'Unknown error',
    }, 'warn');
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = requestQueue.then(operation, operation);
  requestQueue = result.then(() => undefined, () => undefined);
  return result;
}

function loadCache() {
  if (!cachePromise) {
    cachePromise = readSecureJson<GeocodingCache>(storageKeys.geocodingCache).then((stored) => stored ?? {});
  }
  return cachePromise;
}

async function remember(cache: GeocodingCache, cacheKey: string, point: MapPoint | null) {
  cache[cacheKey] = { point, storedAt: Date.now() };
  const entries = Object.entries(cache)
    .sort(([, left], [, right]) => right.storedAt - left.storedAt)
    .slice(0, MAX_CACHE_ENTRIES);
  const next = Object.fromEntries(entries);
  cachePromise = Promise.resolve(next);
  await writeSecureJson(storageKeys.geocodingCache, next);
}

function geocodingUrl(query: string) {
  const configured = process.env.EXPO_PUBLIC_GEOCODING_URL?.trim();
  const baseUrl = (configured || DEFAULT_GEOCODING_URL).replace(/\/+$/, '');
  const params = new URLSearchParams({ format: 'jsonv2', limit: '1', addressdetails: '0', q: query });
  return `${baseUrl}/search?${params.toString()}`;
}

function validCoordinates(latitude: number, longitude: number) {
  return Number.isFinite(latitude)
    && Number.isFinite(longitude)
    && latitude >= -90
    && latitude <= 90
    && longitude >= -180
    && longitude <= 180;
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}
