import * as ExpoCrypto from 'expo-crypto';

/**
 * Random v4 UUID. Browsers only offer crypto.randomUUID on https or localhost,
 * so opening the dev server from a phone over the LAN (http://192.168.x.x)
 * would fail; fall back to building one from getRandomValues, which works there.
 */
export function newUuid(): string {
  const web = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (web && typeof web.randomUUID !== 'function' && typeof web.getRandomValues === 'function') {
    const b = web.getRandomValues(new Uint8Array(16));
    b[6] = (b[6]! & 0x0f) | 0x40;
    b[8] = (b[8]! & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  return ExpoCrypto.randomUUID();
}
