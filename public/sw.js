const ASSETS = 'sila-assets-1'
const PAGES = 'sila-pages-1'
const MAX_ASSETS = 150
const PAGE_WAIT_MS = 2500

async function fromAssets(request, event) {
  const cache = await caches.open(ASSETS)
  const stored = await cache.match(request.url)
  if (stored) return stored
  const response = await fetch(request)
  if (response.ok && response.type === 'basic') {
    const copy = response.clone()
    event.waitUntil((async () => {
      await cache.put(request.url, copy)
      const keys = await cache.keys()
      await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((key) => cache.delete(key)))
    })().catch(() => undefined))
  }
  return response
}

/** Newest page from the network; the last good copy only when the network is slow or gone. */
async function openPage(request, event) {
  const cache = await caches.open(PAGES)
  const shell = appUrl('./')
  const isShell = new URL(request.url).pathname === new URL(shell).pathname
  const network = fetch(request).then(async (response) => {
    if (response.ok && isShell) await cache.put(shell, response.clone())
    return response
  })
  if (!isShell) return network
  event.waitUntil(network.catch(() => undefined))
  const stored = await cache.match(shell)
  if (!stored) return network
  const late = new Promise((resolve) => setTimeout(() => resolve(stored), PAGE_WAIT_MS))
  return Promise.race([network.catch(() => stored), late])
}

function appUrl(path = '') {
  return new URL(path, self.registration.scope).toString()
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys()
    const silaCaches = cacheNames.filter((name) => name.startsWith('sila-') && name !== ASSETS && name !== PAGES)
    await Promise.all(silaCaches.map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Bundle names carry a content hash, so a stored copy can never be out of date.
  if (url.pathname.includes('/assets/')) {
    event.respondWith(fromAssets(request, event))
    return
  }
  if (request.mode === 'navigate') {
    event.respondWith(openPage(request, event))
    return
  }
  event.respondWith(fetch(request))
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }

  const title = data.title || 'صلة'
  const options = {
    body: data.body || 'لديك تحديث جديد في صلة.',
    icon: appUrl('icons/icon-192.png'),
    badge: appUrl('icons/notification-badge.png'),
    tag: data.tag || 'sila-update',
    renotify: true,
    silent: false,
    timestamp: Date.now(),
    data: {
      url: data.url || appUrl('./#/account'),
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = new URL(event.notification.data?.url || appUrl('./#/account'), self.registration.scope).toString()

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if ('focus' in client) {
        await client.navigate(targetUrl)
        return client.focus()
      }
    }
    return self.clients.openWindow(targetUrl)
  })())
})
