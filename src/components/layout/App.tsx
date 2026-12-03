'use client';

import { use, useEffect, type ReactNode } from 'react';
import { browser } from 'react-dom';

import { useAppStore } from '@/hooks/useAppStore';
import { initSyncStatus, useSyncStore } from '@/features/sync/hooks/useSyncStore';
import { preloadGoogle } from '@/lib/google/auth';
import { Button, PAPER, Text, THEME_STORAGE_KEY } from '@/components/ui';
import { Boot } from './Boot';
import { listenForInstallPrompt } from '@/lib/pwa/install';
import { registerServiceWorker } from '@/lib/pwa/serviceWorker';
import { Shell } from './Shell';

/** Applies the theme preference (system/light/dark) and keeps it in step with the OS. */
function useTheme() {
  const preference = useAppStore((s) => s.settings.theme);
  const status = useAppStore((s) => s.status);
  useEffect(() => {
    if (status !== 'ready') return;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // ignore
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const scheme = preference === 'system' ? (media.matches ? 'dark' : 'light') : preference;
      document.documentElement.dataset.theme = scheme;
      for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = PAPER[scheme];
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [preference, status]);
}

/** Sync with Google Drive when the app opens, comes back to the front, or gets back online. */
function useAutoSync() {
  const status = useAppStore((s) => s.status);
  useEffect(() => {
    if (status !== 'ready') return;
    initSyncStatus();
    preloadGoogle();
    const run = () => void useSyncStore.getState().sync(false);
    run();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void useAppStore.getState().refresh(); // the date may have changed overnight
        run();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', run);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', run);
    };
  }, [status]);
}

export function App({ children }: { children: ReactNode }) {
  use(browser('Payoff keeps its data in this browser (IndexedDB) and your Google Drive.'));
  const status = useAppStore((s) => s.status);
  const error = useAppStore((s) => s.error);
  const init = useAppStore((s) => s.init);

  useEffect(() => {
    void init();
    registerServiceWorker();
    listenForInstallPrompt();
  }, [init]);
  useTheme();
  useAutoSync();

  if (status === 'error') {
    return (
      <div className="boot" style={{ flexDirection: 'column', gap: 16, textAlign: 'center' }}>
        <Text variant="heading" as="h1">
          Couldn&apos;t open your data
        </Text>
        <Text color="textMuted" style={{ maxWidth: 420 }}>
          {error}
        </Text>
        <Button title="Try again" onClick={() => window.location.reload()} />
      </div>
    );
  }
  if (status !== 'ready') return <Boot />;
  return <Shell>{children}</Shell>;
}
