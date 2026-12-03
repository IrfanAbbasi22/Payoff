import { DRIVE_SCOPE } from './drive';

/**
 * Google sign-in with the Google Identity Services token flow. Everything runs
 * in the browser: there is no server and no client secret.
 *
 * Access tokens last about an hour. They are kept in localStorage so the
 * installed app stays signed in across restarts until the token expires.
 * Getting a new one needs a tap (browsers block sign-in pop-ups that a tap
 * didn't open), so automatic syncs pause quietly when it has expired and the
 * "Sync" button signs in again, usually without asking anything.
 */
const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const TOKEN_KEY = 'payoff.google.token';
const CONSENT_KEY = 'payoff.google.consented';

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
      initTokenClient(config: {
        client_id: string;
        scope: string;
        login_hint?: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type: string }) => void;
      }): TokenClient;
      revoke(token: string, done?: () => void): void;
    };
  };
}

export function googleSyncAvailable(): boolean {
  return !!clientId;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // private mode: keep going without persistence
  }
}

function stored(): string | null {
  const raw = read(TOKEN_KEY);
  if (!raw) return null;
  try {
    const { token, expiresAt } = JSON.parse(raw) as { token: string; expiresAt: number };
    return Date.now() < expiresAt - 60_000 ? token : null;
  } catch {
    return null;
  }
}

/** True while a sign-in from an earlier visit is still valid (no tap needed to sync). */
export function hasValidToken(): boolean {
  return stored() !== null;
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

/** Start loading Google's script early so the sign-in pop-up opens straight from the tap. */
export function preloadGoogle(): void {
  if (clientId) void loadGis().catch(() => undefined);
}

/**
 * Access token for Drive, or null if the user must sign in first.
 * `interactive` may open Google's pop-up; call it only from a tap.
 */
export async function getAccessToken(interactive: boolean, loginHint?: string | null): Promise<string | null> {
  const cached = stored();
  if (cached) return cached;
  if (!interactive || !clientId) return null;
  const google = await loadGis();
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: `${DRIVE_SCOPE} email`,
      ...(loginHint ? { login_hint: loginHint } : {}),
      callback: (r) => {
        if (!r.access_token) return resolve(null);
        write(CONSENT_KEY, '1');
        write(TOKEN_KEY, JSON.stringify({ token: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 }));
        resolve(r.access_token);
      },
      error_callback: (e) =>
        e.type === 'popup_closed' ? resolve(null) : reject(new Error('Google sign-in was blocked. Allow pop-ups for this site and try again.')),
    });
    client.requestAccessToken({ prompt: read(CONSENT_KEY) ? '' : 'consent' });
  });
}

/** Forget a token Drive rejected so the next sync asks for a fresh one. */
export function invalidateToken(): void {
  write(TOKEN_KEY, null);
}

export async function signOutGoogle(): Promise<void> {
  const token = stored();
  invalidateToken();
  write(CONSENT_KEY, null);
  if (token) {
    const w = window as unknown as { google?: GoogleGlobal };
    w.google?.accounts.oauth2.revoke(token);
  }
}
