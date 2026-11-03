// Loaded by the generated service worker (vite.config.ts → workbox.importScripts).
// Shows the rest-timer notification and, on tap, brings the app back to the page that set it.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'NunMollapp', body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'NunMollapp', {
      body: data.body || '',
      tag: data.tag || 'health-tracker',
      renotify: true,
      icon: '/icon.svg',
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) return c.focus().then(() => ('navigate' in c ? c.navigate(url) : c))
      return self.clients.openWindow(url)
    }),
  )
})
