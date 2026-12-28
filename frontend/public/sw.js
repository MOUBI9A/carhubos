// The small part of CarHub that works when the page is closed: alerts, and a kind page without internet.
// Nothing private is ever kept here: no bookings, no clients, no papers.
const CACHE = 'carhub-shell-1';
const OFFLINE = '/offline.html';
const ICON = '/app/icon-192.png';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, ICON])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('carhub-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  // The picture of the page without internet.
  if (new URL(event.request.url).pathname === ICON) {
    event.respondWith(caches.match(ICON).then((picture) => picture || fetch(event.request)));
    return;
  }
  // Only whole pages, and only when the internet fails. Everything else goes its normal way.
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE).then((page) => page || Response.error())));
});

self.addEventListener('push', (event) => {
  let news = {};
  try {
    news = event.data ? event.data.json() : {};
  } catch {
    news = {};
  }
  event.waitUntil(
    self.registration.showNotification(news.title || 'CarHub', {
      body: news.body || '',
      icon: ICON,
      badge: '/app/badge-96.png',
      tag: news.tag,
      renotify: !!news.tag,
      dir: news.dir || 'auto',
      data: { url: news.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only pages of CarHub, whatever the message says.
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      for (const w of windows) {
        try {
          await w.focus();
          return await w.navigate(url);
        } catch {
          // This window cannot be moved; try the next one.
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
