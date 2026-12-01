// sw.js — the "service worker".
// It keeps a copy of the app's files on the device so the app opens offline.
// It always tries the internet first, so new versions show up straight away,
// and only uses the saved copy when there's no signal.

const CACHE = "meal-planner-v1";

const FILES = [
  "./",
  "index.html",
  "css/style.css",
  "js/app.js",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

// When first installed: save a copy of every file
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

// When a new version takes over: throw away old copies
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Every time the app asks for a file: try the internet, fall back to the saved copy
self.addEventListener("fetch", (event) => {
  const req = event.request;
  // Only handle this app's own files. Anything else (like the database later) goes straight through.
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html")))
  );
});
