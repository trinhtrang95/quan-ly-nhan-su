// Lightweight Service Worker for PWA Desktop/Mobile Installability
// Strictly bypasses caching for Supabase API requests so data is always 100% live from Cloud

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Never intercept cross-origin requests (e.g. R2 CDN images, Supabase, external fonts) or non-GET calls
  if (
    req.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.hostname.includes('supabase.co') ||
    url.pathname.includes('/rest/v1/') ||
    url.pathname.includes('/storage/v1/')
  ) {
    return;
  }

  // Network-first strategy without hard-caching dynamic data
  event.respondWith(fetch(req).catch(() => caches.match(req)));
});
