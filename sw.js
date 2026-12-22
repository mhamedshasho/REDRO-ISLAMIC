const CACHE_NAME = 'redro-islamic-v10';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './quran-typography.css',
  './accessibility-responsive.css',
  './app.js',
  './capgo-updater.js',
  './adhkar-api-data.js',
  './manifest.json',
  './legacy-polyfills.js',
  './offline-data.js',
  './quiz/questions.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((key) =>
          key.startsWith('redro-islamic-') &&
          key !== CACHE_NAME &&
          key !== 'redro-islamic-audio-v1' &&
          key !== 'redro-interface-assets-v1' &&
          key !== 'redro-quran-audio-v1'
        )
        .map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isApiRequest =
    url.hostname === 'api.aladhan.com' ||
    url.hostname === 'api.alquran.cloud' ||
    url.hostname === 'cdn.islamic.network';

  if (isApiRequest) {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match(request))
    );
    return;
  }

  // Leave third-party requests to the browser. The app must not cache
  // arbitrary external content under its own origin cache.
  if (url.origin !== self.location.origin) return;

  // Network-first keeps browser/PWA users current after a website deployment
  // while retaining a cached offline fallback. This does not update APK assets.
  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok && response.type === 'basic') {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        return caches.match('./index.html');
      }
      return Response.error();
    })
  );
});
