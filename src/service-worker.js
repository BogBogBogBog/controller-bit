var APP_PREFIX = 'controllerbit'       // Identifier for this app (this needs to be consistent across every cache update)
var VERSION = '{{ VERSION }}'              // Version of the off-line cache (change this value everytime you want to update cache)
var CACHE_NAME = APP_PREFIX + VERSION
var URLS = ["{{ CACHE_FILES }}"]  // This will be replaced by the deploy-script

/*
 * Update strategy (fixes the "stale app forever" bug):
 *  - HTML navigations: network-first, cache fallback (updates reach users)
 *  - everything else: cache-first, then network, then cache the response
 *  - skipWaiting + clients.claim: the new service worker takes over
 *    immediately instead of waiting for every tab to close
 *  - activate: delete every cache that is not the current one
 */

// Respond with cached resources
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.mode === 'navigate' || (req.method === 'GET' && req.headers.get('accept') && req.headers.get('accept').includes('text/html'))) {
    // network-first for the app shell so deploys land immediately
    e.respondWith(
      fetch(req).then(function (response) {
        var copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        return response;
      }).catch(function () {
        return caches.match(req).then(function (cached) {
          return cached || caches.match('/controller-bit/');
        });
      })
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) { return cached; }
      return fetch(req).then(function (response) {
        if (response.ok && new URL(req.url).origin === self.location.origin) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        }
        return response;
      });
    })
  )
})

// Take over as soon as the new service worker is ready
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
