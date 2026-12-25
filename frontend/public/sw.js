const offlineCache = 'shiba-offline-v1'
const fallback = '/offline.html'

self.addEventListener('install', event => {
  event.waitUntil(caches.open(offlineCache).then(cache => cache.add(fallback)).then(() => self.skipWaiting()))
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

// Ask every tab, since only some may have unlocked audio. Never wait on a frozen tab indefinitely.
function pingTabs(windows, item) {
  if (!windows.length) return Promise.resolve(false)
  const deadline = Date.now() + 1500
  return new Promise(resolve => {
    const ports = []
    const timer = setTimeout(() => finish(false), 1600)
    let remaining = windows.length
    function finish(handled) {
      clearTimeout(timer)
      for (const port of ports) port.close()
      resolve(handled)
    }
    for (const client of windows) {
      const { port1, port2 } = new MessageChannel()
      ports.push(port1)
      port1.onmessage = ({ data }) => {
        if (data || --remaining === 0) finish(Boolean(data))
      }
      client.postMessage({ type: 'shiba-push', ...item, deadline }, [port2])
    }
  })
}

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    const { kind, target, id } = event.data.json()
    const windows = await self.clients.matchAll({ type: 'window' })
    const focused = windows.some(client => client.focused)
    const silent = await pingTabs(windows, { kind, target, id, focused })
    const body = { request: 'New friend request', group: 'New group message', direct: 'New direct message' }[kind]
    await self.registration.showNotification('Shiba', {
      body, icon: '/assets/brand/app-192.png', tag: id, silent, data: { kind, target },
    })
  })())
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const { kind, target } = event.notification.data
    const windows = await self.clients.matchAll({ type: 'window' })
    const app = windows.find(client => {
      const path = new URL(client.url).pathname
      return path === '/' || path.startsWith('/rooms/')
    })
    if (app) {
      await app.focus()
      app.postMessage({ type: 'shiba-open', kind, target })
    } else {
      await self.clients.openWindow('/#notice=' + encodeURIComponent(kind + ':' + target))
    }
  })())
})
