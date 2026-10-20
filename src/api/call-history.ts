import { readSecureJson, removeSecure, storageKeys, writeSecureJson } from '@/api/storage';
import type { EmergencyCall } from '@/api/types';

export type CallHistoryItem = {
  id: string;
  status: EmergencyCall['status'];
  startedAt: string;
  completedAt: string | null;
  resultTitle?: string;
  hospitalName?: string;
};

export async function getCallHistory() {
  const index = await readSecureJson<string[] | CallHistoryItem[]>(storageKeys.callHistory);
  if (!index?.length) return [];
  // Migrate the early single-value format to small per-call SecureStore records.
  if (typeof index[0] === 'object') {
    const legacy = index as CallHistoryItem[];
    await Promise.all(legacy.map((item) => writeSecureJson(itemKey(item.id), item)));
    await writeSecureJson(storageKeys.callHistory, legacy.map((item) => item.id));
    return legacy;
  }
  const records = await Promise.all((index as string[]).map((id) => readSecureJson<CallHistoryItem>(itemKey(id))));
  return records.filter((item): item is CallHistoryItem => Boolean(item));
}

export async function upsertCallHistory(item: CallHistoryItem) {
  const current = await getCallHistory();
  const previous = current.find((entry) => entry.id === item.id);
  const next = [{ ...previous, ...item }, ...current.filter((entry) => entry.id !== item.id)]
    .sort((left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime())
    .slice(0, 30);
  const removed = current.filter((entry) => !next.some((kept) => kept.id === entry.id));
  await Promise.all([
    writeSecureJson(itemKey(item.id), { ...previous, ...item }),
    writeSecureJson(storageKeys.callHistory, next.map((entry) => entry.id)),
    ...removed.map((entry) => removeSecure(itemKey(entry.id))),
  ]);
  return next;
}

export async function patchCallHistory(id: string, patch: Partial<Omit<CallHistoryItem, 'id'>>) {
  const current = await getCallHistory();
  const previous = current.find((entry) => entry.id === id);
  if (!previous) return current;
  return upsertCallHistory({ ...previous, ...patch, id });
}

export async function clearCallHistory() {
  const current = await getCallHistory();
  await Promise.all([removeSecure(storageKeys.callHistory), ...current.map((entry) => removeSecure(itemKey(entry.id)))]);
}

function itemKey(id: string) {
  return `${storageKeys.callHistory}.${id}`;
}
