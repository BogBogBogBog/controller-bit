var APP_PREFIX = 'controllerbit'       // Identifier for this app (this needs to be consistent across every cache update)
var VERSION = '{{ VERSION }}'              // Version of the off-line cache (change this value everytime you want to update cache)
var CACHE_NAME = APP_PREFIX + VERSION
var URLS = ["{{ CACHE_FILES }}"]  // This will be replaced by the deploy-script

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
