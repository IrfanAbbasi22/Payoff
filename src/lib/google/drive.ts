import { SyncError, type RemoteStore, type SyncDocument } from '@/features/sync/services/syncService';

/**
 * The sync file lives in the Drive "appDataFolder": a hidden folder only this
 * app's Google project can see (scope drive.appdata). It never appears in the
 * user's Drive file list and Payoff cannot see any of their other files.
 */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const SYNC_FILE_NAME = 'payoff-sync.json';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

type Fetch = typeof fetch;

async function call(fetchFn: Fetch, token: string, url: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetchFn(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
  } catch {
    throw new SyncError('NETWORK', 'No internet connection. Payoff will sync when you are back online.');
  }
  if (res.status === 401 || res.status === 403) throw new SyncError('AUTH', 'Google sign-in expired. Tap Sync now to sign in again.');
  if (!res.ok) throw new SyncError('NETWORK', `Google Drive returned an error (${res.status}). Try again in a moment.`);
  return res;
}

/** RemoteStore backed by one JSON file in the app's hidden Drive folder. */
export function googleDriveStore(getToken: () => Promise<string>, fetchFn: Fetch = fetch): RemoteStore {
  let fileId: string | null = null;

  const find = async (token: string): Promise<string | null> => {
    if (fileId) return fileId;
    const q = encodeURIComponent(`name = '${SYNC_FILE_NAME}'`);
    const res = await call(fetchFn, token, `${API}/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`);
    const body = (await res.json()) as { files?: { id: string }[] };
    fileId = body.files?.[0]?.id ?? null;
    return fileId;
  };

  return {
    async download() {
      const token = await getToken();
      const id = await find(token);
      if (!id) return null;
      const res = await call(fetchFn, token, `${API}/files/${id}?alt=media`);
      try {
        return (await res.json()) as SyncDocument;
      } catch {
        throw new SyncError('BAD_REMOTE', 'The sync file in Google Drive is damaged.');
      }
    },

    async upload(doc) {
      const token = await getToken();
      const id = await find(token);
      const json = JSON.stringify(doc);
      if (id) {
        await call(fetchFn, token, `${UPLOAD}/files/${id}?uploadType=media`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: json,
        });
        return;
      }
      const boundary = `payoff-${Date.now().toString(36)}`;
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify({ name: SYNC_FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' }) +
        `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${json}\r\n--${boundary}--`;
      const res = await call(fetchFn, token, `${UPLOAD}/files?uploadType=multipart&fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      });
      fileId = ((await res.json()) as { id: string }).id;
    },
  };
}

/** Email of the signed-in Google account, for display. */
export async function fetchAccountEmail(token: string, fetchFn: Fetch = fetch): Promise<string | null> {
  try {
    const res = await fetchFn('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    return ((await res.json()) as { email?: string }).email ?? null;
  } catch {
    return null;
  }
}
