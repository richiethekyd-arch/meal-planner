// sw.js — the "service worker".
// It keeps a copy of the app's files on the device so the app opens offline.
// It always tries the internet first, so new versions show up straight away,
// and only uses the saved copy when there's no signal.

const CACHE = "meal-planner-v20";

// Supabase's add-on, loaded from a public library site
const SUPABASE_LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/dist/umd/supabase.js";

const FILES = [
  "./",
  "index.html",
  "css/style.css",
  "js/config.js",
  "js/db.js",
  "js/app.js",
  "js/meals.js",
  "js/week.js",
  "js/pantry.js",
  "js/shopping.js",
  SUPABASE_LIB,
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
  // Only handle this app's own files and the Supabase add-on.
  // Database requests go straight through and are never saved here.
  const ours = new URL(req.url).origin === self.location.origin || req.url === SUPABASE_LIB;
  if (req.method !== "GET" || !ours) return;

  // "no-cache" checks with GitHub every time, so after an update the phone
  // never mixes old and new files (it still uses the saved copy with no signal).
  event.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html")))
  );
});

// ---------- Reminders (web push) ----------
// Supabase's send-reminders function sends { title, body, url }; show it as a notification
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Meals & Shopping", {
      body: data.body || "",
      icon: "icons/icon-192.png",
      badge: "icons/icon-192.png",
      data: { url: data.url || "#week" },
    })
  );
});

// Tapping the notification opens the app on the right tab
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL("./" + (event.notification.data && event.notification.data.url ? event.notification.data.url : ""), self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) {
          client.navigate(target).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
