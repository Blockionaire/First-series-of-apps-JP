/* =====================================================================
   GOALS — service worker
   =====================================================================
   Network first, cache second. Online you always get the newest
   version; offline the app keeps working from the last one it saw.

   Your goals are not in here — they live in IndexedDB. This only
   caches the app itself.
   ===================================================================== */

const CACHE = "goals-v4";

const SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./supabase-config.js",
  "./css/app.css",
  "./fonts/archivo.woff2",
  "./js/app.js",
  "./js/store.js",
  "./js/progress.js",
  "./js/db.js",
  "./js/sync.js",
  "./js/util.js",
  "./js/cards.js",
  "./js/charts.js",
  "./js/gestures.js",
  "./js/importer.js",
  "./js/forms.js",
  "./js/icons.js",
  "./js/log.js",
  "./js/data/types.js",
  "./js/views/home.js",
  "./js/views/goals.js",
  "./js/views/goal.js",
  "./js/views/curiosity.js",
  "./js/views/topic.js",
  "./js/views/module.js",
  "./js/views/reviews.js",
  "./js/views/review.js",
  "./js/views/search.js",
  "./js/views/settings.js",
  "./js/views/account.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL).catch(e => console.warn("Partial cache:", e)))
      .then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== location.origin) return;   // Supabase talks for itself

  event.respondWith(
    fetch(request)
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
        return response;
      })
      .catch(() => caches.match(request).then(hit => hit || caches.match("./index.html"))));
});
