'use client';

import { create } from 'zustand';

/**
 * The service worker (public/sw.js) keeps a copy of the whole app so it opens
 * offline. A new version is downloaded in the background and waits; the user
 * reloads into it from a banner, so the app never changes under an open form.
 */
interface UpdateState {
  waiting: ServiceWorker | null;
}

export const useUpdateStore = create<UpdateState>(() => ({ waiting: null }));

let registered = false;

export function registerServiceWorker(): void {
  if (registered || process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
  registered = true;
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

  const track = (reg: ServiceWorkerRegistration) => {
    if (reg.waiting && navigator.serviceWorker.controller) useUpdateStore.setState({ waiting: reg.waiting });
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        // Only an *update* waits; the very first install takes over straight away.
        if (worker.state === 'installed' && navigator.serviceWorker.controller) useUpdateStore.setState({ waiting: worker });
      });
    });
  };

  navigator.serviceWorker
    .register(`${base}/sw.js`, { scope: `${base}/`, updateViaCache: 'none' })
    .then((reg) => {
      track(reg);
      // Installed apps can stay open for days: look for a new version when they come back.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void reg.update().catch(() => undefined);
      });
    })
    .catch(() => undefined);

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !useUpdateStore.getState().waiting) return;
    reloading = true;
    window.location.reload();
  });
}

export function applyUpdate(): void {
  const worker = useUpdateStore.getState().waiting;
  if (worker) worker.postMessage({ type: 'SKIP_WAITING' });
}
