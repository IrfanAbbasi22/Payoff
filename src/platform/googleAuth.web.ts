import { DRIVE_SCOPE } from '../sync/drive';

/**
 * Browser build: Google Identity Services token flow. Access tokens last about
 * an hour and are kept for this browser session only. A new token needs a
 * click (browsers block sign-in popups otherwise), so automatic syncs skip
 * quietly when the token has expired and "Sync now" signs in again.
 */
const clientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const STORAGE_KEY = 'payoff.google.token';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}
interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}
interface GoogleGlobal {
  accounts: {
    oauth2: {
      initTokenClient(config: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string }) => void }): TokenClient;
      revoke(token: string, done?: () => void): void;
    };
  };
}

export function googleSyncAvailable(): boolean {
  return !!clientId;
}

function stored(): string | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const { token, expiresAt } = JSON.parse(raw) as { token: string; expiresAt: number };
    return Date.now() < expiresAt - 60_000 ? token : null;
  } catch {
    return null;
  }
}

let script: Promise<GoogleGlobal> | null = null;
function loadGis(): Promise<GoogleGlobal> {
  const w = window as unknown as { google?: GoogleGlobal };
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google);
  script ??= new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = 'https://accounts.google.com/gsi/client';
    el.async = true;
    el.onload = () => (w.google ? resolve(w.google) : reject(new Error('Google sign-in failed to load')));
    el.onerror = () => {
      script = null;
      reject(new Error('Could not reach Google. Check your connection.'));
    };
    document.head.appendChild(el);
  });
  return script;
}

let hasConsented = false;

export async function getAccessToken(interactive: boolean): Promise<string | null> {
  const cached = stored();
  if (cached) return cached;
  if (!interactive || !clientId) return null;
  const google = await loadGis();
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: `${DRIVE_SCOPE} email`,
      callback: (r) => {
        if (!r.access_token) return resolve(null);
        hasConsented = true;
        try {
          sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ token: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 }));
        } catch {
          // private mode: keep it in memory only
        }
        resolve(r.access_token);
      },
      error_callback: (e) => (e.type === 'popup_closed' ? resolve(null) : reject(new Error('Google sign-in was blocked. Allow pop-ups for this site and try again.'))),
    });
    client.requestAccessToken({ prompt: hasConsented ? '' : 'consent' });
  });
}

export async function invalidateToken(_token: string): Promise<void> {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function signOutGoogle(): Promise<void> {
  const token = stored();
  await invalidateToken('');
  if (token) {
    const w = window as unknown as { google?: GoogleGlobal };
    w.google?.accounts.oauth2.revoke(token);
  }
}
