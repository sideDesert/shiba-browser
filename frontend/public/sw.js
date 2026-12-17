const offlineCache = 'shiba-offline-v1'
const fallback = '/offline.html'

self.addEventListener('install', event => {
  event.waitUntil(caches.open(offlineCache).then(cache => cache.add(fallback)))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('shiba-offline-') && name !== offlineCache) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.mode !== 'navigate' || request.method !== 'GET' || url.origin !== self.location.origin) return
  if (!(url.pathname === '/' || url.pathname === '/login' || url.pathname.startsWith('/rooms/') || url.pathname.startsWith('/join/'))) return
  event.respondWith(fetch(request).catch(async () =>
    (await (await caches.open(offlineCache)).match(fallback)) || Response.error()))
})
