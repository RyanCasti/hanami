// Keeps the app's own files on the phone so it opens with no signal.
// Only same-origin GETs are handled: trip data from api.github.com is never cached here.
const CACHE = 'hanami-shell-v44';
const PHOTOS = 'hanami-photos'; // food photos (js/photos.js): kept across app updates
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icon.svg',
  './icon-180.png',
  './icon-192.png',
  './art/wash-mist.svg',
  './art/wash-moonlit.svg',
  './js/app.js',
  './js/art.js',
  './js/dates.js',
  './js/dom.js',
  './js/fx.js',
  './js/icons.js',
  './js/journal.js',
  './js/model.js',
  './js/moments.js',
  './js/ops.js',
  './js/packages.js',
  './js/photos.js',
  './js/safe.js',
  './js/sheet.js',
  './js/shoplist.js',
  './js/store.js',
  './js/theme.js',
  './js/theme-boot.js',
  './js/views/days.js',
  './js/views/food.js',
  './js/views/ideas.js',
  './js/views/meals.js',
  './js/views/shopping.js',
  './js/views/stays.js',
  './js/views/taxi.js',
  './js/views/todos.js',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' skips the browser's HTTP cache, so a fresh deploy never installs yesterday's files.
  const fresh = SHELL.map((url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PHOTOS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Serve the saved copy at once, refresh it in the background for next time.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (event.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const saved = await cache.match(event.request, { ignoreSearch: true });
      const fresh = fetch(event.request)
        .then((res) => {
          if (res.ok) cache.put(event.request, res.clone());
          return res;
        })
        .catch(() => saved || Response.error());
      event.waitUntil(fresh.then(() => {}, () => {}));
      return saved || fresh;
    }),
  );
});
