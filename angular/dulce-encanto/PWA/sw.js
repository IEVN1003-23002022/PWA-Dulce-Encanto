const CACHE_NAME = 'dulce-encanto-static-v1';

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/favicon.ico',
  '/PWA/manifest.webmanifest',
  '/PWA/icons/icon-180x180.png',
  '/PWA/icons/icon-192x192.png',
  '/PWA/icons/icon-512x512.png',
  '/imagenes/logo.png',
  '/imagenes/pasteles.jpg',
  '/imagenes/chispas.jpg',
  '/imagenes/chocolate.jpg',
  '/imagenes/corazon.jpg',
  '/imagenes/red-velvet.jpg',
  '/imagenes/Tarta.png',
  '/imagenes/tres-leches.jpg',
  '/imagenes/vainilla-fresas.jpg',
  '/imagenes/zanahoria.jpg'
];

const STATIC_DESTINATIONS = new Set([
  'style',
  'script',
  'image',
  'font',
  'manifest'
]);

const STATIC_EXTENSIONS = /\.(?:js|mjs|css|png|jpg|jpeg|gif|svg|webp|ico|woff2?|ttf|eot|webmanifest)$/i;

function isExcludedRequest(request, url) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return true;
  }
  if (request.method !== 'GET') {
    return true;
  }
  if (request.credentials === 'include') {
    return true;
  }
  if (request.headers.has('authorization')) {
    return true;
  }
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    return true;
  }
  return false;
}

function isCacheableResponse(response) {
  if (!response || !response.ok) {
    return false;
  }
  if (response.type !== 'basic' && response.type !== 'cors') {
    return false;
  }
  const cacheControl = (response.headers.get('cache-control') || '').toLowerCase();
  if (cacheControl.includes('no-store') || cacheControl.includes('private')) {
    return false;
  }
  if (response.headers.has('set-cookie')) {
    return false;
  }
  return true;
}

function isStaticAsset(request, url) {
  const isSameOrigin = url.origin === self.location.origin;
  const isGoogleFont =
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com';

  if (!isSameOrigin && !isGoogleFont) {
    return false;
  }
  if (url.pathname === '/sw.js') {
    return false;
  }
  return (
    STATIC_DESTINATIONS.has(request.destination) ||
    STATIC_EXTENSIONS.test(url.pathname) ||
    isGoogleFont
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (isExcludedRequest(request, url)) {
    return;
  }

  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (
            isCacheableResponse(response) &&
            (url.pathname === '/' || url.pathname === '/index.html')
          ) {
            const responseClone = response.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put('/index.html', responseClone));
          }
          return response;
        })
        .catch(() =>
          caches
            .match('/index.html')
            .then((cached) => cached || caches.match('/'))
        )
    );
    return;
  }

  if (isStaticAsset(request, url)) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then((cachedResponse) => {
          const networkFetch = fetch(request).then((networkResponse) => {
            if (isCacheableResponse(networkResponse)) {
              cache.put(request, networkResponse.clone());
            }
            return networkResponse;
          });

          if (cachedResponse) {
            networkFetch.catch(() => {});
            return cachedResponse;
          }

          return networkFetch;
        })
      )
    );
  }
});
