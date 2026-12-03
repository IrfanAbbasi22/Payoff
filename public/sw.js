/*
 * Payoff service worker: keeps the whole app on the device so it opens and
 * works offline. `npm run build` fills in BUILD_ID and PRECACHE (every file of
 * the export) via scripts/finalize-sw.mjs; this file as-is is the dev stub.
 *
 * - On install, every page and asset of this version is downloaded into a
 *   cache named after the build. A new version waits until the app says
 *   SKIP_WAITING (the "Reload" banner), so an open form is never swapped out.
 * - Requests for our own files are answered from the cache (query strings are
 *   ignored: /loan/?id=… is the same page for every loan), then the network.
 * - Google sign-in and Drive requests go straight to the network.
 */
const BUILD_ID = 'dev';
const PRECACHE = [];

const CACHE = `payoff-${BUILD_ID}`;
const SCOPE = new URL(self.registration.scope).pathname; // e.g. "/" or "/Payoff/"

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(PRECACHE.map((path) => new Request(SCOPE + path, { cache: 'reload' })));
      // First install: nothing to protect, take over right away.
      if (!self.registration.active) await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith('payoff-') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') void cache.put(req, res.clone());
        return res;
      } catch (error) {
        // Offline and not cached: for a page, fall back to the app shell (the dashboard).
        if (req.mode === 'navigate') {
          const shell = await cache.match(SCOPE, { ignoreSearch: true });
          if (shell) return shell;
        }
        throw error;
      }
    })(),
  );
});
