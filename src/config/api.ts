const API_URL_VARIABLE = 'EXPO_PUBLIC_API_URL';
let runtimeServerUrl: string | null = null;

export function normalizeServerUrl(value: string) {
  const configured = value.trim().replace(/\/+$/, '');
  if (!configured) throw new Error('Введите URL сервера.');

  let parsed: URL;
  try {
    parsed = new URL(configured);
  } catch {
    throw new Error('Введите корректный URL сервера, например http://192.168.1.10:8080.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL сервера должен начинаться с http:// или https://.');
  }

  return configured;
}

export function setRuntimeServerUrl(value: string | null) {
  runtimeServerUrl = value ? normalizeServerUrl(value) : null;
  return runtimeServerUrl;
}

export function getServerUrl() {
  const configured = runtimeServerUrl ?? process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!configured) {
    throw new Error(`Адрес API не задан. Введите URL сервера или укажите ${API_URL_VARIABLE} в сборке.`);
  }
  return normalizeServerUrl(configured);
}

export function getApiBaseUrl() {
  return getApiBaseUrlForServer(getServerUrl());
}

export function getApiBaseUrlForServer(value: string) {
  const normalized = normalizeServerUrl(value);
  return normalized.endsWith('/api/v1') ? normalized : `${normalized}/api/v1`;
}

export function getApiConfigurationError() {
  try {
    getApiBaseUrl();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'Адрес API не задан.';
  }
}
