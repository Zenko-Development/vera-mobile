type LogLevel = 'info' | 'warn' | 'error';

const redactedKeys = new Set([
  'access_token',
  'refresh_token',
  'auth_secret',
  'authorization',
  'device_id',
  'deviceid',
  'car_number',
  'carnumber',
  'latitude',
  'longitude',
  'value',
  'option_ids',
  'lat',
  'lon',
  'accesstoken',
  'refreshtoken',
  'authsecret',
  'token',
  'password',
  'secret',
  'coordinates',
  'auth_header',
  'idempotency_key',
  'qr_payload',
]);

const redactedHeaderNames = new Set(['authorization', 'cookie', 'set-cookie', 'x-api-key', 'idempotency-key']);
const redactedQueryNames = new Set(['token', 'access_token', 'refresh_token', 'auth_secret', 'q', 'query']);

let requestSequence = 0;

export function nextRequestId() {
  requestSequence += 1;
  return `api-${requestSequence}`;
}

export function debugLog(scope: 'API' | 'AUTH' | 'SESSION' | 'GPS' | 'MAP', event: string, details?: unknown, level: LogLevel = 'info') {
  if (!debugEnabled()) return;
  const prefix = `[VERA][${scope}] ${event}`;
  const safeDetails = sanitize(details);
  if (level === 'error') console.error(prefix, safeDetails);
  else if (level === 'warn') console.warn(prefix, safeDetails);
  else console.info(prefix, safeDetails);
}

export function describeRequest(url: string, options: RequestInit) {
  const parsedUrl = parseUrl(url);
  return {
    method: options.method?.toUpperCase() ?? 'GET',
    url: parsedUrl.url,
    path: parsedUrl.path,
    query: parsedUrl.query,
    headers: describeHeaders(options.headers),
    body: describeBody(options.body),
    fetch_options: {
      cache: options.cache ?? 'default',
      credentials: options.credentials ?? 'default',
      mode: options.mode ?? 'default',
      redirect: options.redirect ?? 'follow',
      referrer_policy: options.referrerPolicy ?? 'default',
      integrity: options.integrity ? '[PRESENT]' : 'none',
      keepalive: options.keepalive ?? false,
      signal_attached: Boolean(options.signal),
      signal_aborted: options.signal?.aborted ?? false,
    },
  };
}

export function describeHeaders(headers: HeadersInit | undefined) {
  const result: Record<string, string> = {};
  if (!headers) return result;
  new Headers(headers).forEach((value, name) => {
    if (name.toLowerCase() === 'authorization') result[name] = 'Bearer access_token [REDACTED]';
    else if (name.toLowerCase() === 'idempotency-key') result[name] = '[PRESENT, VALUE REDACTED]';
    else result[name] = redactedHeaderNames.has(name.toLowerCase()) ? '[REDACTED]' : value;
  });
  return result;
}

export function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitize);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      redactedKeys.has(key.toLowerCase()) ? redactedValue(key, item) : sanitize(item),
    ]),
  );
}

function describeBody(body: BodyInit | null | undefined) {
  if (!body) return { type: 'empty', byte_length: 0, value: null };
  if (typeof body !== 'string') return { type: body.constructor?.name ?? typeof body, contents: '[NOT LOGGED]' };
  try {
    const parsed = JSON.parse(body) as unknown;
    return {
      type: 'json',
      byte_length: body.length,
      fields: parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.keys(parsed as Record<string, unknown>) : [],
      value: sanitize(parsed),
    };
  } catch {
    return { type: 'text', length: body.length, contents: '[NOT LOGGED]' };
  }
}

function redactedValue(key: string, value: unknown) {
  if (key.toLowerCase() === 'option_ids' && Array.isArray(value)) return `[REDACTED: ${value.length} item(s)]`;
  if (key.toLowerCase() === 'value' && typeof value === 'string') return `[REDACTED: ${value.length} char(s)]`;
  return '[REDACTED]';
}

function parseUrl(url: string) {
  try {
    const parsed = new URL(url);
    return {
      url: `${parsed.origin}${parsed.pathname}`,
      path: parsed.pathname,
      query: Object.fromEntries([...parsed.searchParams.entries()].map(([key, value]) => [
        key,
        redactedQueryNames.has(key.toLowerCase()) ? '[REDACTED]' : value,
      ])),
    };
  } catch {
    const path = url.split('?')[0];
    return { url: path, path, query: {} };
  }
}

function debugEnabled() {
  return __DEV__ || process.env.EXPO_PUBLIC_API_DEBUG === '1';
}
