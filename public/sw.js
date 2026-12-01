/**
 * Minimal service worker: makes the portals installable and opens the app
 * shell instantly when the network is down. NEVER caches the data APIs or
 * pages — network-first passthrough, so live data keeps its freshness rules
 * (12-second polling, auto-confirmed check-outs) untouched.
 */
const SHELL = 'ps-shell-v1'

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(caches.open(SHELL))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== location.origin) return
  if (event.request.method !== 'GET') return
  // Live data, uploads, auth: always straight to the network.
  if (url.pathname.startsWith('/api/')) return
  event.respondWith(
    fetch(event.request)
      .then(res => {
        // Cache app pages/assets only when they answer cleanly.
        if (res.ok && event.request.mode === 'navigate') {
          const copy = res.clone()
          caches.open(SHELL).then(c => c.put(event.request, copy)).catch(() => {})
        }
        return res
      })
      .catch(() => caches.match(event.request).then(hit => hit || caches.match('/'))),
  )
})
