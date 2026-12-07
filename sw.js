/*
 * Service worker веб-приложения (D-118).
 * Цель: по тапу на иконку всегда открывается последняя версия, а без сети — последняя загруженная.
 *  - страница (index.html) — сначала сеть без HTTP-кеша, при сбое или за 4 с — сохранённая копия;
 *  - файлы с хешем в имени (/_expo/static, /assets) неизменны — берём из кеша, качаем один раз;
 *  - version.json — всегда из сети: по нему открытое приложение узнаёт о новой сборке.
 */
const BUILD = '202612071244-efb0471';
const BASE = '/padel';
const SHELL = 'shell-v1';
const ASSETS = 'assets-v1';
const INDEX = BASE + '/index.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    fetch(INDEX, { cache: 'no-store' })
      .then((res) => (res.ok ? caches.open(SHELL).then((c) => c.put(INDEX, res)) : undefined))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

async function freshShell() {
  const cache = await caches.open(SHELL);
  try {
    const res = await Promise.race([fetch(INDEX, { cache: 'no-store' }), timeout(4000)]);
    if (res && res.ok) {
      cache.put(INDEX, res.clone());
      return res;
    }
  } catch (e) {
    // нет сети или она медленная — ниже отдаём сохранённую страницу
  }
  return (await cache.match(INDEX)) || fetch(INDEX);
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.status === 200) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE + '/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(freshShell());
    return;
  }
  if (url.pathname === BASE + '/version.json' || url.pathname === BASE + '/sw.js') {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }
  if (url.pathname.startsWith(BASE + '/_expo/static/') || url.pathname.startsWith(BASE + '/assets/')) {
    event.respondWith(cacheFirst(req));
  }
});

self.addEventListener('message', (event) => {
  if (event.data === 'build') event.source && event.source.postMessage({ build: BUILD });
});
