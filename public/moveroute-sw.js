/* Safe static-only cache. Sensitive API requests, documents and pages are never cached. */
const VERSION = 'mr-static-2026-12-v1';
const STATIC_ASSETS = new Set([
  '/icons/moveroute.svg',
  '/icons/moveroute-192.png',
  '/icons/moveroute-512.png',
  '/customer.webmanifest',
  '/captain.webmanifest'
]);
self.addEventListener('install', event => { self.skipWaiting(); });
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('mr-static-') && name !== VERSION).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode === 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !STATIC_ASSETS.has(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  })());
});
