var APP_PREFIX = 'controllerbit'       // Identifier for this app (this needs to be consistent across every cache update)
var VERSION = '2.0.1'              // Version of the off-line cache (change this value everytime you want to update cache)
var CACHE_NAME = APP_PREFIX + VERSION
var URLS = ['/controller-bit/','/controller-bit/app.js','/controller-bit/assets/fa-brands-400-8ea87917.woff2','/controller-bit/assets/fa-brands-400-a3b98177.svg','/controller-bit/assets/fa-brands-400-cda59d6e.ttf','/controller-bit/assets/fa-brands-400-e4299464.eot','/controller-bit/assets/fa-brands-400-f9217f66.woff','/controller-bit/assets/fa-regular-400-79d08806.eot','/controller-bit/assets/fa-regular-400-be0a0849.svg','/controller-bit/assets/fa-regular-400-cb9e9e69.woff','/controller-bit/assets/fa-regular-400-e42a8844.woff2','/controller-bit/assets/fa-regular-400-e8711bbb.ttf','/controller-bit/assets/fa-solid-900-373c04fd.eot','/controller-bit/assets/fa-solid-900-3f6d3488.woff','/controller-bit/assets/fa-solid-900-9674eb1b.svg','/controller-bit/assets/fa-solid-900-9834b82a.woff2','/controller-bit/assets/fa-solid-900-af639750.ttf','/controller-bit/img/icon/any/pwa-192x192.png','/controller-bit/img/icon/any/pwa-512x512.png','/controller-bit/img/icon/maskable/maskable_icon_x1.png','/controller-bit/img/icon/maskable/maskable_icon_x128.png','/controller-bit/img/icon/maskable/maskable_icon_x144.png','/controller-bit/img/icon/maskable/maskable_icon_x152.png','/controller-bit/img/icon/maskable/maskable_icon_x384.png','/controller-bit/img/icon/maskable/maskable_icon_x512.png','/controller-bit/img/icon/maskable/maskable_icon_x72.png','/controller-bit/img/icon/maskable/maskable_icon_x96.png','/controller-bit/index.html','/controller-bit/styles.css']  // This will be replaced by the deploy-script

// Respond with cached resources
self.addEventListener('fetch', function (e) {
  console.log('fetch request : ' + e.request.url)
  e.respondWith(
    caches.match(e.request).then(function (request) {
      if (request) { // if cache is available, respond with cache
        console.log('responding with cache : ' + e.request.url)
        return request
      } else {       // if there are no cache, try fetching request
        console.log('file is not cached, fetching : ' + e.request.url)
        return fetch(e.request)
      }

      // You can omit if/else for console.log & put one line below like this too.
      // return request || fetch(e.request)
    })
  )
})

// Cache resources
self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      console.log('installing cache : ' + CACHE_NAME)
      return cache.addAll(URLS)
    })
  )
})

// Delete outdated caches
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keyList) {
      // `keyList` contains all cache names under your username.github.io
      // filter out ones that has this app prefix to create white list
      var cacheWhitelist = keyList.filter(function (key) {
        return key.indexOf(APP_PREFIX)
      })
      // add current cache name to white list
      cacheWhitelist.push(CACHE_NAME)

      return Promise.all(keyList.map(function (key, i) {
        if (cacheWhitelist.indexOf(key) === -1) {
          console.log('deleting cache : ' + keyList[i] )
          return caches.delete(keyList[i])
        }
      }))
    })
  )
})
