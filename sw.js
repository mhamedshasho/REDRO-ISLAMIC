const CACHE_NAME = 'redro-islamic-v20';
const REMOTE_SITE_BASE = 'https://mhamedshasho.github.io/REDRO-ISLAMIC/';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './quran-typography.css',
  './accessibility-responsive.css',
  './app.js',
  './account.js',
  './adhkar-api-data.js',
  './manifest.json',
  './legacy-polyfills.js',
  './offline-data.js',
  './quiz/questions.json',
  './assets/logo-circle-192.png',
  './assets/logo-circle-512.png',
  './assets/logo-square-192.png',
  './assets/logo-square-512.png',
  './assets/logo-square-1024.png'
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

async function fetchRemoteSiteAsset(request) {
  const localUrl = new URL(request.url);
  const remotePath = localUrl.pathname.startsWith('/') ? localUrl.pathname.slice(1) : localUrl.pathname;
  const remoteUrl = new URL(remotePath + localUrl.search, REMOTE_SITE_BASE);
  const headers = new Headers(request.headers);
  headers.delete('host');

  const remoteRequest = new Request(remoteUrl.href, {
    method: 'GET',
    headers,
    mode: 'cors',
    credentials: 'omit',
    redirect: 'follow',
    cache: 'no-store'
  });

  const response = await fetch(remoteRequest);
  if (response.ok) {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isApiRequest =
    url.hostname === 'api.aladhan.com' ||
    url.hostname === 'api.alquran.cloud' ||
    url.hostname === 'cdn.islamic.network' ||
    url.hostname === 'api.islamic.app';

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

  if (url.origin !== self.location.origin) return;

  // Native Capacitor keeps the https://localhost origin so existing local
  // storage and IndexedDB records remain available. Only its web assets are
  // fetched from the trusted hosted site.
  const isNativeLocalOrigin = self.location.origin === 'https://localhost';
  if (isNativeLocalOrigin && url.pathname === '/native-neon-bridge.js') {
    // This bundle exists only inside the updated APK; never proxy it to Pages.
    event.respondWith(fetch(request));
    return;
  }
  if (isNativeLocalOrigin) {
    event.respondWith(
      fetchRemoteSiteAsset(request).catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return Response.error();
      })
    );
    return;
  }

  // Browser/PWA users use their own hosted origin with a network-first cache.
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
      if (request.mode === 'navigate') return caches.match('./index.html');
      return Response.error();
    })
  );
});
