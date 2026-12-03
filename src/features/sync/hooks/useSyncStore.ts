import { create } from 'zustand';

import { DEFAULT_SYNC } from '@/lib/db/queries/settings';
import { fetchAccountEmail, googleDriveStore } from '@/lib/google/drive';
import { getAccessToken, googleSyncAvailable, hasValidToken, invalidateToken, signOutGoogle } from '@/lib/google/auth';
import { SyncError, syncNow } from '../services/syncService';
import { onLocalChange, useAppStore } from '@/hooks/useAppStore';

/**
 * - unavailable: this build has no Google client ID.
 * - off: Drive not connected on this device.
 * - idle: connected and up to date (or nothing to do).
 * - needs_sign_in: connected, but Google needs a tap to hand out a new token.
 */
export type SyncStatus = 'unavailable' | 'off' | 'idle' | 'syncing' | 'needs_sign_in' | 'error';

interface SyncState {
  status: SyncStatus;
  message: string | null;
  /** Changes on this device that are not in Google Drive yet. Survives reloads. */
  pending: boolean;
  /** Connect this device to Google Drive and run the first sync (merges both sides). */
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  /** `interactive` may show Google sign-in (only call it from a tap); automatic syncs never do. */
  sync: (interactive?: boolean) => Promise<void>;
}

const AUTO_SYNC_DELAY_MS = 3000;
const PENDING_KEY = 'payoff.sync.pending';
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;
let changeSeq = 0;

function settings() {
  return useAppStore.getState().settings.sync;
}

function savePending(pending: boolean): void {
  try {
    if (pending) localStorage.setItem(PENDING_KEY, '1');
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // ignore
  }
}

function loadPending(): boolean {
  try {
    return localStorage.getItem(PENDING_KEY) === '1';
  } catch {
    return false;
  }
}

function setPending(pending: boolean): void {
  savePending(pending);
  useSyncStore.setState({ pending });
}

export const useSyncStore = create<SyncState>((set, get) => ({
  status: 'off',
  message: null,
  pending: false,

  connect: async () => {
    if (!googleSyncAvailable()) return;
    set({ status: 'syncing', message: null });
    try {
      const token = await getAccessToken(true);
      if (!token) {
        set({ status: 'off', message: 'Google sign-in was cancelled.' });
        return;
      }
      const account = await fetchAccountEmail(token);
      await useAppStore.getState().setSetting('sync', { ...settings(), enabled: true, account });
      setPending(true);
      await get().sync(true);
    } catch (e) {
      set({ status: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  },

  disconnect: async () => {
    if (timer) clearTimeout(timer);
    await signOutGoogle();
    await useAppStore.getState().setSetting('sync', DEFAULT_SYNC);
    setPending(false);
    set({ status: googleSyncAvailable() ? 'off' : 'unavailable', message: null });
  },

  sync: async (interactive = false) => {
    if (!settings().enabled || !googleSyncAvailable()) return;
    if (running) {
      again = true;
      return running;
    }
    const ctx = useAppStore.getState().ctx;
    if (!ctx) return;
    running = (async () => {
      const startedAt = changeSeq;
      let token: string | null = null;
      try {
        token = await getAccessToken(interactive, settings().account);
        if (!token) {
          set({ status: 'needs_sign_in', message: interactive ? 'Google sign-in was cancelled.' : null });
          return;
        }
        set({ status: 'syncing', message: null });
        const t = token;
        const result = await syncNow(ctx, googleDriveStore(async () => t));
        const app = useAppStore.getState();
        await app.setSetting('sync', { ...settings(), lastSyncedAt: result.at });
        if (result.pulled) await app.refresh();
        if (changeSeq === startedAt) setPending(false);
        set({ status: 'idle', message: null });
      } catch (e) {
        if (e instanceof SyncError && e.code === 'AUTH') {
          invalidateToken();
          set({ status: 'needs_sign_in', message: null });
        } else {
          set({ status: 'error', message: e instanceof Error ? e.message : String(e) });
        }
      }
    })().finally(() => {
      running = null;
      if (again) {
        again = false;
        void get().sync(false);
      }
    });
    return running;
  },
}));

/** After the user changes something, sync a few seconds later (batching quick edits). */
export function scheduleSync(delayMs = AUTO_SYNC_DELAY_MS): void {
  if (!settings().enabled) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void useSyncStore.getState().sync(false);
  }, delayMs);
}

onLocalChange(() => {
  changeSeq++;
  if (settings().enabled) setPending(true);
  scheduleSync();
});

/** Set the initial status once settings are loaded. */
export function initSyncStatus(): void {
  if (!googleSyncAvailable()) {
    useSyncStore.setState({ status: 'unavailable', pending: false });
    return;
  }
  if (!settings().enabled) {
    useSyncStore.setState({ status: 'off', pending: false });
    return;
  }
  useSyncStore.setState({ status: hasValidToken() ? 'idle' : 'needs_sign_in', pending: loadPending() });
}
