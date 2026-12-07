import { newUuid } from '@/utils/uuid';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newUuid', () => {
  const real = globalThis.crypto;
  afterEach(() => Object.defineProperty(globalThis, 'crypto', { value: real, configurable: true }));

  it('builds a v4 UUID when randomUUID is missing (plain http on a LAN address)', () => {
    Object.defineProperty(globalThis, 'crypto', {
      value: { getRandomValues: (a: Uint8Array<ArrayBuffer>) => real.getRandomValues(a) },
      configurable: true,
    });
    const ids = new Set(Array.from({ length: 50 }, () => newUuid()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(V4);
  });
});
