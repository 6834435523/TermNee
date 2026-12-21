// Build __BUILD_VERSION__
const oldCaches = 'term-nee-shell-';

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(oldCaches)).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
