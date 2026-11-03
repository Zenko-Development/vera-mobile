import type { PropsWithChildren } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { clearCallHistory } from '@/api/call-history';
import { ApiError, authorizedRequest, errorMessage, logoutStoredSession, rawRequest, subscribeToSessionInvalidation } from '@/api/client';
import { debugLog } from '@/api/debug';
import { readSecureJson, removeSecure, storageKeys, writeSecureJson } from '@/api/storage';
import type {
  ApiEnvelope,
  ChecklistRun,
  DeviceCredentials,
  DeviceSession,
  EmergencyCall,
  TrackingPolicy,
} from '@/api/types';
import { getApiBaseUrl, getApiBaseUrlForServer, getServerUrl, normalizeServerUrl, setRuntimeServerUrl } from '@/config/api';
import { startBackgroundTracking, stopBackgroundTracking, subscribeToLocationIssue } from '@/services/location-task';

type SessionContextValue = {
  ready: boolean;
  serverUrl: string;
  serverConfigured: boolean;
  credentials: DeviceCredentials | null;
  session: DeviceSession | null;
  activeCall: EmergencyCall | null;
  activeRun: ChecklistRun | null;
  lastRunId: string | null;
  policy: TrackingPolicy | null;
  locationIssue: string | null;
  saveServerUrl: (serverUrl: string) => Promise<void>;
  configure: (credentials: DeviceCredentials) => Promise<void>;
  login: (carNumber: string) => Promise<void>;
  logout: () => Promise<void>;
  forgetDevice: () => Promise<void>;
  refreshOperationalState: () => Promise<void>;
  setActiveCall: (call: EmergencyCall | null) => Promise<void>;
  setActiveRun: (run: ChecklistRun | null) => void;
  setLastRunId: (runId: string | null) => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

async function optionalGet<T>(path: string) {
  try {
    const response = await authorizedRequest<ApiEnvelope<T>>(path);
    return response.data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      debugLog('SESSION', 'optional resource is absent', { path, status: 404 });
      return null;
    }
    throw error;
  }
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => {
    try { return getServerUrl(); } catch { return ''; }
  });
  const [serverConfigured, setServerConfigured] = useState(false);
  const [credentials, setCredentials] = useState<DeviceCredentials | null>(null);
  const [session, setSession] = useState<DeviceSession | null>(null);
  const [activeCall, setActiveCallState] = useState<EmergencyCall | null>(null);
  const [activeRun, setActiveRun] = useState<ChecklistRun | null>(null);
  const [lastRunId, setLastRunIdState] = useState<string | null>(null);
  const [policy, setPolicy] = useState<TrackingPolicy | null>(null);
  const [locationIssue, setLocationIssue] = useState<string | null>(null);

  useEffect(() => subscribeToSessionInvalidation(() => {
    debugLog('SESSION', 'received central session invalidation');
    setSession(null);
    setActiveCallState(null);
    setActiveRun(null);
    setLastRunIdState(null);
    setPolicy(null);
    void stopBackgroundTracking().catch(() => undefined);
  }), []);

  useEffect(() => subscribeToLocationIssue(setLocationIssue), []);

  useEffect(() => {
    if (!ready) return;
    if (session && policy) {
      void startBackgroundTracking(policy, activeCall?.status === 'active')
        .catch((error) => setLocationIssue(errorMessage(error, 'Не удалось запустить передачу GPS')));
      return;
    }
    void stopBackgroundTracking().catch(() => undefined);
  }, [activeCall, policy, ready, session]);

  const setActiveCall = useCallback(async (call: EmergencyCall | null) => {
    debugLog('SESSION', 'active call state changed', { call_id: call?.id ?? null, status: call?.status ?? null });
    setActiveCallState(call);
    if (call?.status === 'active') await writeSecureJson(storageKeys.activeCallId, call.id);
    else {
      await Promise.all([removeSecure(storageKeys.activeCallId), removeSecure(storageKeys.lastRunId), removeSecure(storageKeys.lastLocationSubmission)]);
      setLastRunIdState(null);
    }
  }, []);

  const setLastRunId = useCallback(async (runId: string | null) => {
    setLastRunIdState(runId);
    if (runId) await writeSecureJson(storageKeys.lastRunId, runId);
    else await removeSecure(storageKeys.lastRunId);
  }, []);

  const refreshOperationalState = useCallback(async () => {
    const sessionForLog = await readSecureJson<DeviceSession>(storageKeys.session);
    debugLog('SESSION', 'restoring operational state', {
      requests: ['/emergency-calls/active', '/checklist-runs/active', '/device/geo-tracking-policy'],
      authorization_attached: Boolean(sessionForLog?.access_token),
    });
    const [callResult, runResult, policyResult] = await Promise.allSettled([
      optionalGet<EmergencyCall>('/emergency-calls/active'),
      optionalGet<ChecklistRun>('/checklist-runs/active'),
      optionalGet<TrackingPolicy>('/device/geo-tracking-policy'),
    ]);
    if (callResult.status === 'fulfilled') await setActiveCall(callResult.value);
    if (runResult.status === 'fulfilled') setActiveRun(runResult.value);
    if (policyResult.status === 'fulfilled') {
      setPolicy(policyResult.value);
      if (policyResult.value) await writeSecureJson(storageKeys.trackingPolicy, policyResult.value);
    }
    const storedSession = await readSecureJson<DeviceSession>(storageKeys.session);
    setSession(storedSession);
    debugLog('SESSION', 'operational state restored', {
      active_call: callResult.status === 'fulfilled' ? callResult.value?.id ?? null : 'request failed',
      active_run: runResult.status === 'fulfilled' ? runResult.value?.id ?? null : 'request failed',
      tracking_policy: policyResult.status,
      session_present: Boolean(storedSession),
    });
    const failed = [callResult, runResult, policyResult].find((result) => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
  }, [setActiveCall]);

  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      const [savedServerUrl, savedCredentials, savedSession, savedLastRunId, savedPolicy] = await Promise.all([
        readSecureJson<string>(storageKeys.serverUrl),
        readSecureJson<DeviceCredentials>(storageKeys.credentials),
        readSecureJson<DeviceSession>(storageKeys.session),
        readSecureJson<string>(storageKeys.lastRunId),
        readSecureJson<TrackingPolicy>(storageKeys.trackingPolicy),
      ]);
      if (!mounted) return;
      if (savedServerUrl) {
        try {
          const normalizedServerUrl = setRuntimeServerUrl(savedServerUrl);
          setServerUrl(normalizedServerUrl ?? '');
          setServerConfigured(true);
        } catch {
          await removeSecure(storageKeys.serverUrl);
          setRuntimeServerUrl(null);
          try { setServerUrl(getServerUrl()); } catch { setServerUrl(''); }
          setServerConfigured(false);
        }
      } else {
        setRuntimeServerUrl(null);
        try { setServerUrl(getServerUrl()); } catch { setServerUrl(''); }
        setServerConfigured(false);
      }
      debugLog('SESSION', 'bootstrap storage read completed', {
        server_url_saved: Boolean(savedServerUrl),
        credentials_present: Boolean(savedCredentials),
        session_present: Boolean(savedSession),
        last_run_present: Boolean(savedLastRunId),
        cached_tracking_policy_present: Boolean(savedPolicy),
      });
      const normalizedCredentials = savedCredentials
        ? { deviceId: savedCredentials.deviceId, authSecret: savedCredentials.authSecret }
        : null;
      if (normalizedCredentials) await writeSecureJson(storageKeys.credentials, normalizedCredentials);
      setCredentials(normalizedCredentials);
      setLastRunIdState(savedLastRunId);
      setPolicy(savedPolicy);
      if (savedCredentials && savedSession) {
        try {
          await refreshOperationalState();
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            await Promise.all([removeSecure(storageKeys.session), removeSecure(storageKeys.idempotencyOutbox)]);
            if (mounted) setSession(null);
          }
        }
      } else if (mounted) {
        setSession(null);
      }
      if (mounted) setReady(true);
    }
    void bootstrap().catch((error) => {
      debugLog('SESSION', 'bootstrap failed', { message: errorMessage(error) }, 'error');
      if (mounted) {
        setSession(null);
        setReady(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, [refreshOperationalState]);

  const saveServerUrl = useCallback(async (value: string) => {
    let previousApiBaseUrl: string | null = null;
    try { previousApiBaseUrl = getApiBaseUrl(); } catch { /* No previous server. */ }
    const normalized = normalizeServerUrl(value);
    const nextApiBaseUrl = getApiBaseUrlForServer(normalized);
    const controller = new AbortController();
    const pingTimer = setTimeout(() => controller.abort(), 10_000);
    debugLog('SESSION', 'checking server before saving URL', {
      endpoint: `${nextApiBaseUrl}/ping`,
      authorization_attached: false,
    });
    try {
      await rawRequest<unknown>(
        `${nextApiBaseUrl}/ping`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        },
        0,
      );
    } finally {
      clearTimeout(pingTimer);
    }
    debugLog('SESSION', 'server check succeeded', { endpoint: `${nextApiBaseUrl}/ping` });

    await writeSecureJson(storageKeys.serverUrl, normalized);
    setRuntimeServerUrl(normalized);
    if (previousApiBaseUrl && previousApiBaseUrl !== nextApiBaseUrl) {
      await stopBackgroundTracking().catch(() => undefined);
      await Promise.all([
        removeSecure(storageKeys.session),
        removeSecure(storageKeys.activeCallId),
        removeSecure(storageKeys.lastRunId),
        removeSecure(storageKeys.trackingPolicy),
        removeSecure(storageKeys.lastLocationSubmission),
        removeSecure(storageKeys.lastDeviceLocationSubmission),
        removeSecure(storageKeys.idempotencyOutbox),
        clearCallHistory(),
      ]);
      setSession(null);
      setActiveCallState(null);
      setActiveRun(null);
      setLastRunIdState(null);
      setPolicy(null);
    }
    setServerUrl(normalized);
    setServerConfigured(true);
    debugLog('SESSION', 'server URL saved', {
      api_base_url: nextApiBaseUrl,
      server_changed: Boolean(previousApiBaseUrl && previousApiBaseUrl !== nextApiBaseUrl),
      source: 'user_input',
    });
  }, []);

  const configure = useCallback(async (value: DeviceCredentials) => {
    getApiBaseUrl();
    const normalized = { deviceId: value.deviceId.trim(), authSecret: value.authSecret.trim() };
    await writeSecureJson(storageKeys.credentials, normalized);
    debugLog('SESSION', 'device configuration saved', {
      api_url_source: 'saved_url_or_env_fallback',
      device_id_saved: true,
      auth_secret_saved: true,
    });
    setCredentials(normalized);
  }, []);

  const login = useCallback(
    async (carNumber: string) => {
      if (!credentials) throw new Error('Сначала настройте устройство');
      debugLog('AUTH', 'login started', {
        endpoint: '/device-access/login',
        body_fields: ['device_id', 'auth_secret', 'car_number'],
      });
      const response = await rawRequest<ApiEnvelope<Omit<DeviceSession, 'carNumber'>>>(
        `${getApiBaseUrl()}/device-access/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            device_id: credentials.deviceId,
            auth_secret: credentials.authSecret,
            car_number: carNumber.trim().toUpperCase(),
          }),
        },
        0,
      );
      const next = { ...response.data, carNumber: carNumber.trim().toUpperCase() };
      await removeSecure(storageKeys.lastDeviceLocationSubmission);
      await writeSecureJson(storageKeys.session, next);
      debugLog('AUTH', 'login succeeded; access and refresh tokens saved', {
        access_token_saved: true,
        refresh_token_saved: true,
        shift_expires_at: next.expires_at,
      });
      try {
        const trackingPolicy = await optionalGet<TrackingPolicy>('/device/geo-tracking-policy');
        setPolicy(trackingPolicy);
        if (trackingPolicy) await writeSecureJson(storageKeys.trackingPolicy, trackingPolicy);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await removeSecure(storageKeys.session);
          setSession(null);
          throw error;
        }
        // Login itself succeeded. Secondary state can be refreshed from the workspace.
      }
      setSession((await readSecureJson<DeviceSession>(storageKeys.session)) ?? next);
    },
    [credentials],
  );

  const logout = useCallback(async () => {
    const activeCallId = await readSecureJson<string>(storageKeys.activeCallId);
    if (activeCallId) throw new Error('Сначала завершите или отмените активный вызов');
    const current = await readSecureJson<DeviceSession>(storageKeys.session);
    const currentCredentials = await readSecureJson<DeviceCredentials>(storageKeys.credentials);
    debugLog('AUTH', 'logout started', {
      endpoint: '/device-access/logout',
      refresh_token_present: Boolean(current?.refresh_token),
      session_present: Boolean(current),
    });
    try {
      await logoutStoredSession(currentCredentials);
    } catch (error) {
      debugLog('AUTH', 'server logout failed; local session has already been removed', {
        message: errorMessage(error),
      }, 'warn');
    }
    await stopBackgroundTracking().catch(() => undefined);
    await Promise.all([removeSecure(storageKeys.session), removeSecure(storageKeys.activeCallId), removeSecure(storageKeys.lastRunId), removeSecure(storageKeys.lastLocationSubmission), removeSecure(storageKeys.lastDeviceLocationSubmission), removeSecure(storageKeys.idempotencyOutbox), clearCallHistory()]);
    setSession(null);
    setActiveCallState(null);
    setActiveRun(null);
    setLastRunIdState(null);
    setPolicy(null);
    debugLog('AUTH', 'local logout completed; tokens and shift state removed');
  }, []);

  const forgetDevice = useCallback(async () => {
    await logout();
    await Promise.all([removeSecure(storageKeys.credentials), removeSecure(storageKeys.trackingPolicy)]);
    setCredentials(null);
    setPolicy(null);
  }, [logout]);

  const value = useMemo(
    () => ({
      ready,
      serverUrl,
      serverConfigured,
      credentials,
      session,
      activeCall,
      activeRun,
      lastRunId,
      policy,
      locationIssue,
      saveServerUrl,
      configure,
      login,
      logout,
      forgetDevice,
      refreshOperationalState,
      setActiveCall,
      setActiveRun,
      setLastRunId,
    }),
    [ready, serverUrl, serverConfigured, credentials, session, activeCall, activeRun, lastRunId, policy, locationIssue, saveServerUrl, configure, login, logout, forgetDevice, refreshOperationalState, setActiveCall, setLastRunId],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
