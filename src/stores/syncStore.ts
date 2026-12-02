import { create } from 'zustand';

import { DEFAULT_SYNC } from '../db/repositories/settings';
import { getAccessToken, googleSyncAvailable, invalidateToken, signOutGoogle } from '../platform/googleAuth';
import { fetchAccountEmail, googleDriveStore } from '../sync/drive';
import { SyncError, syncNow } from '../sync/syncService';
import { onLocalChange, useAppStore } from './appStore';

export type SyncStatus = 'unavailable' | 'off' | 'idle' | 'syncing' | 'needs_sign_in' | 'error';

interface SyncState {
  status: SyncStatus;
  message: string | null;
  /** Connect this device to Google Drive and run the first sync (merges both sides). */
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  /** `interactive` may show Google sign-in; automatic syncs never do. */
  sync: (interactive?: boolean) => Promise<void>;
}

const AUTO_SYNC_DELAY_MS = 3000;
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;

function settings() {
  return useAppStore.getState().settings.sync;
}

export const useSyncStore = create<SyncState>((set, get) => ({
  status: googleSyncAvailable() ? 'off' : 'unavailable',
  message: null,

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
      await get().sync(true);
    } catch (e) {
      set({ status: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  },

  disconnect: async () => {
    if (timer) clearTimeout(timer);
    await signOutGoogle();
    await useAppStore.getState().setSetting('sync', DEFAULT_SYNC);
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
      set({ status: 'syncing', message: null });
      let token: string | null = null;
      try {
        token = await getAccessToken(interactive);
        if (!token) {
          set({ status: 'needs_sign_in', message: 'Sign in to Google to sync.' });
          return;
        }
        const t = token;
        const result = await syncNow(ctx, googleDriveStore(async () => t));
        const app = useAppStore.getState();
        await app.setSetting('sync', { ...settings(), lastSyncedAt: result.at });
        if (result.pulled) await app.refresh();
        set({ status: 'idle', message: null });
      } catch (e) {
        if (e instanceof SyncError && e.code === 'AUTH') {
          if (token) await invalidateToken(token);
          set({ status: 'needs_sign_in', message: e.message });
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

onLocalChange(() => scheduleSync());

/** Set the initial status once settings are loaded. */
export function initSyncStatus(): void {
  const s = useSyncStore.getState();
  if (!googleSyncAvailable()) useSyncStore.setState({ status: 'unavailable' });
  else if (!settings().enabled) useSyncStore.setState({ status: 'off' });
  else if (s.status === 'off' || s.status === 'unavailable') useSyncStore.setState({ status: 'idle' });
}
