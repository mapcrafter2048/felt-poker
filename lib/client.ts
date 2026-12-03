import type { Snapshot } from './protocol';

export type RoomResponse = { snapshot?: Snapshot; recovery?: string; error?: string };

export async function roomRequest(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(`/api/rooms${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    signal: signal ?? AbortSignal.timeout(12_000),
  });
  const data: RoomResponse = response.status === 204 ? {} : await response.json();
  return { status: response.status, ok: response.ok, data };
}

export function saveRecovery(code: string, recovery: string) {
  try { localStorage.setItem(`felt-recovery-${code}`, recovery); } catch { /* The code is also shown immediately. */ }
}

export function readRecovery(code: string) {
  try { return localStorage.getItem(`felt-recovery-${code}`) ?? ''; } catch { return ''; }
}

export function requestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = bytes[6] & 15 | 64;
  bytes[8] = bytes[8] & 63 | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const formatChips = (amount: number) => new Intl.NumberFormat('en-US').format(amount);
