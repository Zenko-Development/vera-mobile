import type { ApiEnvelope, DeviceCredentials, DeviceSession } from '@/api/types';
import { readSecureJson, removeSecure, storageKeys, writeSecureJson } from '@/api/storage';
import { debugLog, describeHeaders, describeRequest, nextRequestId, sanitize } from '@/api/debug';
import { getApiBaseUrl, setRuntimeServerUrl } from '@/config/api';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public payload?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function createIdempotencyKey() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

type PendingMutation = {
  key: string;
  createdAt: number;
  method: string;
  path: string;
  body: string;
};
type MutationOutbox = Record<string, PendingMutation>;
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;
let outboxQueue: Promise<void> = Promise.resolve();

function withOutbox<T>(operation: () => Promise<T>): Promise<T> {
  const result = outboxQueue.then(operation, operation);
  outboxQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function mutationKey(fingerprint: string, method: string, path: string, body: string) {
  return withOutbox(async () => {
    const now = Date.now();
    const stored = (await readSecureJson<MutationOutbox>(storageKeys.idempotencyOutbox)) ?? {};
    const outbox = Object.fromEntries(
      Object.entries(stored)
        .filter(([, value]) => now - value.createdAt < 24 * 60 * 60 * 1000)
        .sort(([, left], [, right]) => left.createdAt - right.createdAt)
        .slice(-30),
    );
    const existing = outbox[fingerprint];
    if (existing) {
      debugLog('API', 'idempotency key reused', { method, path, idempotency_key: existing.key });
      return existing.key;
    }
    const key = createIdempotencyKey();
    outbox[fingerprint] = { key, createdAt: now, method, path, body };
    await writeSecureJson(storageKeys.idempotencyOutbox, outbox);
    debugLog('API', 'idempotency key created', { method, path, idempotency_key: key, body_bytes: body.length });
    return key;
  });
}

async function clearMutation(fingerprint: string, key: string) {
  await withOutbox(async () => {
    const outbox = (await readSecureJson<MutationOutbox>(storageKeys.idempotencyOutbox)) ?? {};
    if (outbox[fingerprint]?.key !== key) return;
    delete outbox[fingerprint];
    if (Object.keys(outbox).length) await writeSecureJson(storageKeys.idempotencyOutbox, outbox);
    else await removeSecure(storageKeys.idempotencyOutbox);
  });
}

async function parseResponse(response: Response) {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export function errorMessage(error: unknown, fallback = 'Не удалось выполнить запрос') {
  if (error instanceof ApiError) return error.message || fallback;
  if (error instanceof Error && error.name === 'AbortError') return 'Сервер не ответил вовремя';
  if (error instanceof TypeError) return 'Не удалось подключиться к API. Проверьте адрес сервера, доступность сети и настройки CORS.';
  if (error instanceof Error) return error.message || fallback;
  return fallback;
}

export async function rawRequest<T>(
  url: string,
  options: RequestInit,
  retries = 1,
  requestId = nextRequestId(),
  attempt = 1,
): Promise<T> {
  const startedAt = Date.now();
  const timeoutController = options.signal ? null : new AbortController();
  const timeout = timeoutController
    ? setTimeout(() => timeoutController.abort(), DEFAULT_REQUEST_TIMEOUT_MS)
    : null;
  const requestOptions = timeoutController ? { ...options, signal: timeoutController.signal } : options;
  debugLog('API', `${requestId} → request`, { ...describeRequest(url, options), attempt });
  try {
    const response = await fetch(url, requestOptions);
    const payload = await parseResponse(response);
    if (!response.ok) {
      const message =
        payload && typeof payload === 'object' && 'message' in payload
          ? String((payload as { message: unknown }).message)
          : `Ошибка сервера (${response.status})`;
      debugLog('API', `${requestId} ← HTTP error`, {
        status: response.status,
        status_text: response.statusText,
        duration_ms: Date.now() - startedAt,
        response_headers: describeHeaders(response.headers),
        idempotency_replayed: response.headers.get('Idempotency-Replayed') === 'true',
        message,
        response_body: sanitize(payload),
      }, 'error');
      throw new ApiError(message, response.status, payload);
    }
    debugLog('API', `${requestId} ← response`, {
      status: response.status,
      status_text: response.statusText,
      duration_ms: Date.now() - startedAt,
      response_headers: describeHeaders(response.headers),
      idempotency_replayed: response.headers.get('Idempotency-Replayed') === 'true',
      response_body: payload === undefined ? null : sanitize(payload),
    });
    return payload as T;
  } catch (error) {
    if (!(error instanceof ApiError)) {
      debugLog('API', `${requestId} ✕ network/runtime error`, {
        duration_ms: Date.now() - startedAt,
        attempt,
        name: error instanceof Error ? error.name : typeof error,
        message: error instanceof Error ? error.message : 'Unknown error',
        will_retry: retries > 0,
      }, 'error');
    }
    if (retries > 0 && !(error instanceof ApiError)) {
      debugLog('API', `${requestId} ↻ retry`, { next_attempt: attempt + 1 }, 'warn');
      return rawRequest<T>(url, options, retries - 1, requestId, attempt + 1);
    }
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function refreshStoredSession(session: DeviceSession, signal?: AbortSignal) {
  debugLog('AUTH', 'refresh started', {
    endpoint: '/device-access/refresh',
    refresh_token_present: true,
    previous_shift_expires_at: session.expires_at,
  });
  const envelope = await rawRequest<ApiEnvelope<Omit<DeviceSession, 'carNumber'>>>(
    `${getApiBaseUrl()}/device-access/refresh`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
      signal,
    },
    0,
  );
  const next = { ...envelope.data, carNumber: session.carNumber };
  await writeSecureJson(storageKeys.session, next);
  debugLog('AUTH', 'refresh succeeded; rotated token pair saved', {
    access_token_saved: true,
    refresh_token_saved: true,
    shift_expires_at: next.expires_at,
  });
  return next;
}

let refreshInFlight: Promise<DeviceSession> | null = null;
let sessionInvalidationInFlight: Promise<void> | null = null;
let logoutInProgress = false;
const rejectedRefreshTokens = new Set<string>();
const sessionInvalidationListeners = new Set<() => void>();

export function subscribeToSessionInvalidation(listener: () => void) {
  sessionInvalidationListeners.add(listener);
  return () => { sessionInvalidationListeners.delete(listener); };
}

async function invalidateSession() {
  if (!sessionInvalidationInFlight) {
    sessionInvalidationInFlight = (async () => {
      debugLog('AUTH', 'session invalidated; local tokens and operational IDs will be removed', undefined, 'warn');
      await Promise.all([
        removeSecure(storageKeys.session),
        removeSecure(storageKeys.activeCallId),
        removeSecure(storageKeys.lastRunId),
        removeSecure(storageKeys.lastLocationSubmission),
        removeSecure(storageKeys.lastDeviceLocationSubmission),
        removeSecure(storageKeys.idempotencyOutbox),
      ]);
      sessionInvalidationListeners.forEach((listener) => listener());
    })().finally(() => {
      sessionInvalidationInFlight = null;
    });
  }
  return sessionInvalidationInFlight;
}

function rememberRejectedRefreshToken(refreshToken: string) {
  rejectedRefreshTokens.add(refreshToken);
  while (rejectedRefreshTokens.size > 8) {
    const oldest = rejectedRefreshTokens.values().next().value;
    if (typeof oldest !== 'string') break;
    rejectedRefreshTokens.delete(oldest);
  }
}

async function rejectSessionIfCurrent(refreshToken: string) {
  // Mark the token before touching async storage. Any request that arrives while
  // cleanup is running must fail locally instead of starting another refresh.
  rememberRejectedRefreshToken(refreshToken);
  const current = await readSecureJson<DeviceSession>(storageKeys.session);
  if (current?.refresh_token === refreshToken) await invalidateSession();
  else if (current) debugLog('AUTH', 'stale refresh rejection ignored because the token pair was already rotated', undefined, 'warn');
}

async function refreshOnce(rejectedSession: DeviceSession) {
  if (logoutInProgress || rejectedRefreshTokens.has(rejectedSession.refresh_token)) {
    await rejectSessionIfCurrent(rejectedSession.refresh_token);
    throw new ApiError('Сессия устройства недействительна. Откройте смену заново.', 401);
  }
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const current = await readSecureJson<DeviceSession>(storageKeys.session);
      if (!current) throw new ApiError('Смена не открыта', 401);
      if (logoutInProgress || rejectedRefreshTokens.has(current.refresh_token)) {
        await rejectSessionIfCurrent(current.refresh_token);
        throw new ApiError('Сессия устройства недействительна. Откройте смену заново.', 401);
      }

      // Another request may already have rotated the one-time refresh token.
      // In that case use the newly stored pair instead of replaying the old token.
      if (current.refresh_token !== rejectedSession.refresh_token) {
        debugLog('AUTH', 'using token pair already refreshed by a parallel request');
        return current;
      }
      const controller = new AbortController();
      const refreshTimer = setTimeout(() => controller.abort(), 10_000);
      try {
        return await refreshStoredSession(current, controller.signal);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await rejectSessionIfCurrent(current.refresh_token);
        }
        throw error;
      } finally {
        clearTimeout(refreshTimer);
      }
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function logoutStoredSession(credentials: DeviceCredentials | null) {
  logoutInProgress = true;
  try {
    // Let a pending refresh finish (it has a 10-second timeout), then use the
    // only current pair. This avoids logging out with a token just rotated by
    // a parallel request and prevents refresh from recreating local state.
    if (refreshInFlight) {
      try {
        await refreshInFlight;
      } catch {
        // A terminal refresh failure already invalidated the local session.
      }
    }

    const current = await readSecureJson<DeviceSession>(storageKeys.session);
    await invalidateSession();

    if (!credentials || !current) {
      debugLog('AUTH', 'remote logout skipped: there is no local session');
      return;
    }
    if (rejectedRefreshTokens.has(current.refresh_token) || sessionExpired(current)) {
      debugLog('AUTH', 'remote logout skipped: refresh token is already invalid or expired');
      return;
    }

    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 3_000);
    try {
      await rawRequest(`${getApiBaseUrl()}/device-access/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: current.refresh_token }),
        signal: controller.signal,
      }, 0);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        rememberRejectedRefreshToken(current.refresh_token);
        debugLog('AUTH', 'remote logout confirmed that the session was already invalid', undefined, 'warn');
        return;
      }
      throw error;
    } finally {
      clearTimeout(abortTimer);
    }
  } finally {
    logoutInProgress = false;
  }
}

export async function authorizedRequest<T>(
  path: string,
  init: RequestInit & { idempotent?: boolean } = {},
): Promise<T> {
  if (logoutInProgress) throw new ApiError('Выполняется выход из системы', 401);
  const [savedServerUrl, credentials, storedSession] = await Promise.all([
    readSecureJson<string>(storageKeys.serverUrl),
    readSecureJson<DeviceCredentials>(storageKeys.credentials),
    readSecureJson<DeviceSession>(storageKeys.session),
  ]);
  if (savedServerUrl) setRuntimeServerUrl(savedServerUrl);
  const apiBaseUrl = getApiBaseUrl();
  let session = storedSession;
  if (!credentials || !session) {
    debugLog('AUTH', 'protected request blocked before fetch', {
      path,
      credentials_present: Boolean(credentials),
      session_present: Boolean(session),
    }, 'error');
    throw new ApiError('Смена не открыта', 401);
  }
  if (rejectedRefreshTokens.has(session.refresh_token)) {
    await rejectSessionIfCurrent(session.refresh_token);
    throw new ApiError('Сессия устройства недействительна. Откройте смену заново.', 401);
  }

  if (tokenExpiresSoon(session.access_token)) {
    debugLog('AUTH', 'access token expires soon; refreshing before protected request', { path });
    session = await refreshOnce(session);
  }

  const { idempotent, ...requestInit } = init;
  const method = requestInit.method?.toUpperCase() ?? 'GET';
  const serializedBody = typeof requestInit.body === 'string' ? requestInit.body : '';
  const fingerprint = `${method}\n${path}\n${serializedBody}`;
  const idempotencyKey = idempotent ? await mutationKey(fingerprint, method, path, serializedBody) : null;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${session.access_token}`,
    ...(requestInit.body ? { 'Content-Type': 'application/json' } : {}),
    ...(requestInit.headers as Record<string, string> | undefined),
  };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const perform = () => rawRequest<T>(`${apiBaseUrl}${path}`, { ...requestInit, headers });
  try {
    const result = await perform();
    if (idempotencyKey) await clearMutation(fingerprint, idempotencyKey);
    return result;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      debugLog('AUTH', 'protected request returned 401; refreshing token pair', { path }, 'warn');
      session = await refreshOnce(session);

      headers.Authorization = `Bearer ${session.access_token}`;
      try {
        const result = await perform();
        if (idempotencyKey) await clearMutation(fingerprint, idempotencyKey);
        return result;
      } catch (retryError) {
        if (idempotencyKey && retryError instanceof ApiError) await clearMutation(fingerprint, idempotencyKey);
        if (retryError instanceof ApiError && retryError.status === 401) {
          await rejectSessionIfCurrent(session.refresh_token);
        }
        throw retryError;
      }
    }
    if (idempotencyKey && error instanceof ApiError) await clearMutation(fingerprint, idempotencyKey);
    throw error;
  }
}

function tokenExpiresSoon(token: string) {
  const expiresAt = tokenExpirationMillis(token);
  return expiresAt !== null && expiresAt <= Date.now() + 30_000;
}

function sessionExpired(session: DeviceSession) {
  const shiftExpiration = Date.parse(session.expires_at);
  const refreshExpiration = tokenExpirationMillis(session.refresh_token);
  return (Number.isFinite(shiftExpiration) && shiftExpiration <= Date.now())
    || (refreshExpiration !== null && refreshExpiration <= Date.now());
}

function tokenExpirationMillis(token: string) {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const parsed = JSON.parse(decodeBase64Url(payload)) as { exp?: number };
    return typeof parsed.exp === 'number' ? parsed.exp * 1000 : null;
  } catch {
    return null;
  }
}

function decodeBase64Url(value: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  let bits = 0;
  let bitCount = 0;
  let result = '';
  for (const character of normalized) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error('Invalid base64url');
    bits = (bits << 6) | index;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      result += String.fromCharCode((bits >> bitCount) & 0xff);
    }
  }
  return result;
}
