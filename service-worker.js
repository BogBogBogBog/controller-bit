var APP_PREFIX = 'controllerbit'       // Identifier for this app (this needs to be consistent across every cache update)
var VERSION = '2.5.0'              // Version of the off-line cache (change this value everytime you want to update cache)
var CACHE_NAME = APP_PREFIX + VERSION
var URLS = ['/controller-bit/','/controller-bit/app.js','/controller-bit/assets/fa-brands-400-8ea87917.woff2','/controller-bit/assets/fa-brands-400-a3b98177.svg','/controller-bit/assets/fa-brands-400-cda59d6e.ttf','/controller-bit/assets/fa-brands-400-e4299464.eot','/controller-bit/assets/fa-brands-400-f9217f66.woff','/controller-bit/assets/fa-regular-400-79d08806.eot','/controller-bit/assets/fa-regular-400-be0a0849.svg','/controller-bit/assets/fa-regular-400-cb9e9e69.woff','/controller-bit/assets/fa-regular-400-e42a8844.woff2','/controller-bit/assets/fa-regular-400-e8711bbb.ttf','/controller-bit/assets/fa-solid-900-373c04fd.eot','/controller-bit/assets/fa-solid-900-3f6d3488.woff','/controller-bit/assets/fa-solid-900-9674eb1b.svg','/controller-bit/assets/fa-solid-900-9834b82a.woff2','/controller-bit/assets/fa-solid-900-af639750.ttf','/controller-bit/img/icon/any/pwa-192x192.png','/controller-bit/img/icon/any/pwa-512x512.png','/controller-bit/img/icon/maskable/maskable_icon_x1.png','/controller-bit/img/icon/maskable/maskable_icon_x128.png','/controller-bit/img/icon/maskable/maskable_icon_x144.png','/controller-bit/img/icon/maskable/maskable_icon_x152.png','/controller-bit/img/icon/maskable/maskable_icon_x384.png','/controller-bit/img/icon/maskable/maskable_icon_x512.png','/controller-bit/img/icon/maskable/maskable_icon_x72.png','/controller-bit/img/icon/maskable/maskable_icon_x96.png','/controller-bit/index.html','/controller-bit/styles.css']  // This will be replaced by the deploy-script

/*
 * Update strategy (v3 - FIX.md follow-up: "still the same" after deploys).
 *
 * Everything is NETWORK-FIRST with cache fallback. The previous
 * cache-first-for-assets rule let a page pair FRESH html with STALE app.js
 * (the html arrived from network, the js from the previous version's
 * cache), which is exactly the "my fix never arrives" experience.
 * Offline still works: the fallback reads the last-good cache, refreshed
 * in the background on every successful fetch.
 */

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') { return; }
  e.respondWith(
    fetch(req).then(function (response) {
      if (response.ok && new URL(req.url).origin === self.location.origin) {
        var copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
      }
      return response;
    }).catch(function () {
      return caches.match(req).then(function (cached) {
        if (cached) { return cached; }
        if (req.mode === 'navigate') {
          return caches.match('/controller-bit/');
        }
        return Response.error();
      });
    })
  );
});

/* Take over as soon as the new service worker is ready */
self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(URLS);
    }).then(function () {
      return self.skipWaiting();
    })
  )
})

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keyList) {
      // delete every cache that is not the current one (old versions included)
      return Promise.all(keyList.map(function (key) {
        if (key !== CACHE_NAME) {
          return caches.delete(key)
        }
      }))
    }).then(function () {
      return self.clients.claim();
    })
  )
})
