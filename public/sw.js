const CACHE_NAME = 'lexiroot-v8-static';
const API_CACHE_NAME = 'lexiroot-v8-api';
const ACTIVE_CACHES = new Set([CACHE_NAME, API_CACHE_NAME]);

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/styles/design-system.css',
  '/assets/feed/plate.jpg',
  '/assets/feed/battery.jpg',
  '/assets/feed/steps.jpg',
  '/assets/feed/bulb.jpg',
  '/assets/feed/fire.jpg',
  '/assets/feed/bridge.jpg',
  '/assets/feed/wave.jpg',
  '/assets/feed/coffee.jpg',
  '/assets/feed/compass.jpg',
  '/js/app.js',
  '/js/core/a11y-perf.js',
  '/js/core/api.js',
  '/js/core/data-seed.js',
  '/js/core/icons.js',
  '/js/core/srs-fsrs.js',
  '/js/core/store.js',
  '/js/features/curve-view.js',
  '/js/features/etymology-tree.js',
  '/js/features/mascot-delight.js',
  '/js/features/prepared-cards.js',
  '/js/features/quiz-output.js',
  '/js/features/reader-view.js',
  '/js/features/speaking-coach.js',
  '/js/features/study-deck.js',
  '/js/features/swipe-feed.js',
  '/js/features/today-view.js',
  '/js/features/ui-kit.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          CORE_ASSETS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
          )
        )
      )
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
            .filter((key) => !ACTIVE_CACHES.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function networkFirstApi(request) {
  const cache = await caches.open(API_CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(
      JSON.stringify({
        ok: false,
        offline: true,
        error: '当前处于离线状态，已为你保留本地学习数据'
      }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      }
    );
  }
}

async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put('/index.html', response.clone()).catch(() => {});
    }
    return response;
  } catch {
    return (
      (await cache.match('/index.html')) ||
      (await cache.match('/')) ||
      new Response('Offline - LexiRoot AI', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      })
    );
  }
}

async function cacheFirstStatic(request, isImmutableImage) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  if (cached) {
    if (!isImmutableImage) {
      // Background revalidate so shell updates arrive smoothly
      fetch(request)
        .then((fresh) => {
          if (fresh && fresh.ok) {
            cache.put(request, fresh.clone()).catch(() => {});
          }
        })
        .catch(() => {});
    }
    return cached;
  }

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    return new Response('Offline asset unavailable', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never cache or intercept non-GET requests (e.g. POST /api/ai/*)
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirstApi(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  const isImmutableImage = url.pathname.startsWith('/images/') || url.pathname.startsWith('/assets/feed/');
  event.respondWith(cacheFirstStatic(request, isImmutableImage));
});

