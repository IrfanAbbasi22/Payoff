import { googleDriveStore, SYNC_FILE_NAME } from '@/lib/google/drive';
import type { SyncDocument } from '@/features/sync/services/syncService';
import { emptySyncData } from '@/features/sync/utils/merge';

const doc: SyncDocument = { app: 'payoff', kind: 'sync', format: 1, schemaVersion: 2, updatedAt: '2025-04-10T04:00:00.000Z', data: emptySyncData() };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Google Drive store', () => {
  it('creates the file in the app folder on first upload, then updates it in place', async () => {
    const calls: { url: string; method: string; body?: string; auth?: string }[] = [];
    let stored: string | null = null;
    const fetchFn = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method ?? 'GET', body: init.body as string, auth: (init.headers as Record<string, string>).Authorization });
      if (url.includes('/drive/v3/files?spaces=appDataFolder')) return json({ files: stored ? [{ id: 'f1' }] : [] });
      if (url.includes('uploadType=multipart')) {
        stored = 'created';
        return json({ id: 'f1' });
      }
      if (url.includes('/upload/drive/v3/files/f1')) return json({ id: 'f1' });
      if (url.includes('/files/f1?alt=media')) return json(doc);
      return json({}, 404);
    });
    const store = googleDriveStore(async () => 'tok', fetchFn as unknown as typeof fetch);
    expect(await store.download()).toBeNull();
    await store.upload(doc);
    const create = calls.find((c) => c.url.includes('uploadType=multipart'))!;
    expect(create.method).toBe('POST');
    expect(create.body).toContain(`"name":"${SYNC_FILE_NAME}"`);
    expect(create.body).toContain('"parents":["appDataFolder"]');
    expect(calls.every((c) => c.auth === 'Bearer tok')).toBe(true);

    await store.upload(doc);
    expect(calls[calls.length - 1]).toMatchObject({ method: 'PATCH' });
    expect(await store.download()).toEqual(doc);
  });

  it('reports expired sign-in and network failures as sync errors', async () => {
    const expired = googleDriveStore(async () => 'tok', (async () => json({}, 401)) as unknown as typeof fetch);
    await expect(expired.download()).rejects.toMatchObject({ code: 'AUTH' });
    const offline = googleDriveStore(async () => 'tok', (async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch);
    await expect(offline.download()).rejects.toMatchObject({ code: 'NETWORK' });
  });
});
