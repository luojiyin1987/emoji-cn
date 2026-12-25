const CACHE_PREFIX = 'emoji-cn-';
const CACHE_NAME = `${CACHE_PREFIX}v12`;
const STATIC_CACHE_URLS = [
  './',
  './index.html',
  './favicon.ico',
  './static/css/style.css',
  './static/js/categories.js',
  './static/js/search.js',
  './static/js/main.js',
  './static/js/emoji-data.js',
  './manifest.json',
  './static/icons/icon-192x192.png',
  './static/icons/icon-512x512.png'
];

const STATIC_ASSET_PATHNAMES = new Set(
  STATIC_CACHE_URLS.map((assetUrl) => new URL(assetUrl, self.location.href).pathname)
);

function matchCurrentCache(request) {
  return caches.open(CACHE_NAME).then((cache) => cache.match(request));
}

function cacheResponse(event, request, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') {
    return response;
  }
  const responseClone = response.clone();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone))
  );
  return response;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();

  const precacheRequests = STATIC_CACHE_URLS.map(
    (assetUrl) => new Request(new URL(assetUrl, self.location.href).href, { cache: 'reload' })
  );

  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(precacheRequests))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((cacheName) => cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME)
            .map((cacheName) => caches.delete(cacheName))
        )
      )
    ])
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (STATIC_ASSET_PATHNAMES.has(url.pathname)) {
    event.respondWith(
      matchCurrentCache(event.request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(event.request).then((response) => cacheResponse(event, event.request, response));
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => cacheResponse(event, event.request, response))
      .catch(() => matchCurrentCache(event.request))
  );
});
