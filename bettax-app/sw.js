// BetTax service worker: offline app shell with a network-first strategy for same-origin files.
// Bump CACHE_NAME whenever a shell file is added or renamed so old caches are removed on activate.
const CACHE_NAME = 'bettax-shell-v4';
const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './tailwind-lite.css',
  './app.js',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS).then(() =>
        // Optional: the SheetJS copy only exists if it was added to the project. A missing file must not fail the install.
        cache.add('./vendor/xlsx.full.min.js').catch(() => {})))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        // Keep the worker alive until the copy is stored; otherwise the write can be cut short.
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
      }
      return response;
    } catch (error) {
      const cached = await caches.match(request, { ignoreSearch: true });
      if (cached) return cached;
      // Offline deep link (e.g. /a/b/page): the shell's relative asset URLs resolve under that path, so look
      // the file up by name at the app root instead.
      const name = url.pathname.split('/').pop();
      if (name && request.mode !== 'navigate') {
        const rootCopy = await caches.match(new URL(name, self.registration.scope), { ignoreSearch: true });
        if (rootCopy) return rootCopy;
      }
      // Offline navigation to a URL we never cached (e.g. a deep link): serve the app shell.
      if (request.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      return Response.error();
    }
  })());
});
