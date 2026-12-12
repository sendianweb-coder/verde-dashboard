// Verde service worker — phase 1: installable, online-first shell.
//
// Deliberate limits: no ERP data is cached, no request is queued, and only same-origin
// navigations and the precached offline assets are handled. Authenticated and cross-origin
// API traffic always goes to the network untouched, so a shared browser cannot replay
// another account's records.
//
// Phase 3 adds the 'push' and 'notificationclick' listeners at the bottom. Receiving push
// still does not register, prompt, or subscribe anything by itself.
const CACHE_NAME = 'verde-shell-v1'
// shortcut: the cache version is manual; bump CACHE_NAME when offline.html or the precached
// icon changes, otherwise installed workers keep the old copy. Add a build-time revision once
// those assets change often.
const OFFLINE_URL = '/offline.html'
// Precache only the offline explanation and the logo it shows.
const PRECACHE_URLS = [OFFLINE_URL, '/icons/icon-192.png']
// Separate from the shell cache so activation cleanup never deletes the device opt-in state.
const PUSH_STATE_CACHE = 'verde-push-state-v1'
const PUSH_STATE_PATH = '/__verde_push_state'
const ALLOWED_PATH_PREFIXES = ['/admin', '/store-keeper', '/employee', '/accounts', '/login']

self.addEventListener('install', (event) => {
  // No skipWaiting() here on purpose: a new worker must never take over a tab that still
  // has unsaved form or inventory edits. Activation is requested by the user in the app.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith('verde-shell-') && name !== CACHE_NAME).map((name) => caches.delete(name)))),
  )
})

self.addEventListener('message', (event) => {
  // Sent only by the app's "Reload" button after the user accepts the update prompt.
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || /^\/api(?:\/|$)/.test(url.pathname)) {
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(OFFLINE_URL)
        return (
          cached ??
          new Response('You are offline. Verde needs an internet connection to load and save data.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        )
      }),
    )
    return
  }

  // Everything else keeps normal HTTP caching and the network: only the precached offline
  // assets are answered from the cache, so no ERP record or API response is ever stored.
  if (PRECACHE_URLS.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname).then((cached) => cached ?? fetch(request)))
  }
})

const readPushDeviceState = async () => {
  try {
    const cache = await caches.open(PUSH_STATE_CACHE)
    const response = await cache.match(PUSH_STATE_PATH)
    if (!response) return null
    const state = await response.json()
    return state && typeof state === 'object' ? state : null
  } catch {
    return null
  }
}

const safeText = (value, maxLength) => {
  if (typeof value !== 'string') return null
  const text = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
  return text ? text.slice(0, maxLength) : null
}

// The worker never fetches ERP data for a push. It only opens a same-origin internal path,
// rejecting protocol-relative, encoded, external and API targets.
const safeInternalPath = (raw) => {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 512) return null
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || /[\u0000-\u001f\u007f]/.test(raw)) return null

  let decoded
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    return null
  }
  if (!decoded.startsWith('/') || decoded.startsWith('//') || decoded.includes('\\')) return null

  let url
  try {
    url = new URL(raw, self.location.origin)
  } catch {
    return null
  }
  if (url.origin !== self.location.origin) return null
  const allowed = ALLOWED_PATH_PREFIXES.some((prefix) => url.pathname === prefix || url.pathname.startsWith(prefix + '/'))
  if (!allowed) return null
  return url.pathname + url.search
}

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let payload = {}
    try {
      const parsed = event.data ? event.data.json() : null
      payload = parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      payload = {}
    }

    const eventId = safeText(payload.eventId, 200)
    const title = safeText(payload.title, 60) || 'Verde'
    const body = safeText(payload.body, 180) || 'You have a new notification in Verde.'
    // Always display a received push (Safari may revoke permission otherwise). The local
    // opt-in state only gates the deep link, never the mandatory visible notification.
    const state = await readPushDeviceState()
    const target = state && state.enabled === true ? safeInternalPath(payload.url) : null
    const tag = eventId ? 'verde-' + eventId.slice(0, 120) : 'verde-notification'

    await self.registration.showNotification(title, {
      body,
      tag,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: target || '/login', eventId: eventId || null },
    }).catch(() => undefined)

    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    windows.forEach((client) => {
      try {
        client.postMessage({ type: 'verde-push-received', eventId: eventId || null })
      } catch {
        // A closed or racing client is harmless.
      }
    })
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const state = await readPushDeviceState()
    const requested = safeInternalPath(event.notification.data && event.notification.data.url)
    // After explicit sign-out/disable, do not deep-link into an account-scoped screen.
    const target = state && state.enabled === true && requested ? requested : '/login'
    const absolute = new URL(target, self.location.origin).href

    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      try {
        if (new URL(client.url).origin !== self.location.origin) continue
        await client.focus()
        if (typeof client.navigate === 'function') {
          try {
            await client.navigate(absolute)
            return
          } catch {
            // Fall through to the in-app navigation message.
          }
        }
        client.postMessage({ type: 'verde-navigate', path: target })
        return
      } catch {
        // Try the next window, then open a new one.
      }
    }

    await self.clients.openWindow(absolute)
  })())
})
