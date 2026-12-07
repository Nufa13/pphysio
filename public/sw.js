/* People's Physio — service worker for PWA installability + offline shell.
   Bump CACHE_VERSION when this file's caching logic changes. */
const CACHE_VERSION = 'peoples-physio-v1';
const SCOPE = self.registration.scope;
const url = (path) => new URL(path, SCOPE).href;

const PRECACHE = [
  '',
  'index.html',
  'manifest.webmanifest',
  'favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
].map(url);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    // Cache individually so one missing file cannot break installation.
    await Promise.all(PRECACHE.map(async (asset) => {
      try {
        await cache.add(asset);
      } catch {
        /* ignore individual failures */
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) return; // Supabase/API calls untouched
  if (requestUrl.pathname.endsWith('/sw.js')) return;

  // App routes: network first, fall back to the cached app shell.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(url('index.html'), copy));
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE_VERSION);
        return (await cache.match(url('index.html')))
          || (await cache.match(url('')))
          || Response.error();
      }
    })());
    return;
  }

  // Static assets: serve cached copy immediately, refresh in the background.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(request);

    const network = fetch(request).then((response) => {
      if (response && response.status === 200 && response.type === 'basic') {
        const copy = response.clone();
        cache.put(request, copy);
      }
      return response;
    }).catch(() => cached);

    return cached || network;
  })());
});
