import type { DeviceProvisioningPayload } from '@/api/types';

const PROVISIONING_TYPE = 'vera.device.provisioning';
const PROVISIONING_VERSION = 1;
const MAX_QR_PAYLOAD_LENGTH = 16_384;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseDeviceProvisioningPayload(rawPayload: string): DeviceProvisioningPayload {
  if (!rawPayload || rawPayload.length > MAX_QR_PAYLOAD_LENGTH) {
    throw new Error('QR-код не содержит корректные данные подключения.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawPayload);
  } catch {
    throw new Error('Это не QR-код настройки планшета «Вера».');
  }

  if (!isObject(parsed)) {
    throw new Error('QR-код настройки имеет неверный формат.');
  }
  if (parsed.type !== PROVISIONING_TYPE || parsed.version !== PROVISIONING_VERSION) {
    throw new Error('Тип или версия QR-кода не поддерживается приложением.');
  }
  if (typeof parsed.device_id !== 'string' || !UUID_PATTERN.test(parsed.device_id.trim())) {
    throw new Error('QR-код содержит некорректный ID планшета.');
  }
  if (typeof parsed.auth_secret !== 'string' || !parsed.auth_secret.trim()) {
    throw new Error('QR-код не содержит секрет планшета.');
  }

  return {
    type: PROVISIONING_TYPE,
    version: PROVISIONING_VERSION,
    device_id: parsed.device_id.trim(),
    auth_secret: parsed.auth_secret.trim(),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
