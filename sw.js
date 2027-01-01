// Change VERSION every time you publish a change, or phones keep the old files.
const VERSION = 'wardrobe-v10';
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/screens.js', 'js/data.js', 'js/images.js', 'js/backup.js',
  'vendor/dexie-4.0.11.min.js', 'vendor/jszip-3.10.1.min.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache =>
    cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k.startsWith('wardrobe-') && k !== VERSION).map(k => caches.delete(k)))));
});

self.addEventListener('fetch', event => {
  // Never handle or make requests to other sites.
  if (new URL(event.request.url).origin !== self.location.origin) {
    event.respondWith(Response.error());
    return;
  }
  event.respondWith(caches.open(VERSION)
    .then(cache => cache.match(event.request, { ignoreSearch: true }))
    .then(hit => hit || fetch(event.request)));
});
