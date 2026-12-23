// Car Doctor service worker: network first, cache fallback, so you get
// updates when online and the app still works offline.
// Bump VERSION whenever app files change so old caches get cleared.
const VERSION = "v22";
const CACHE = "car-doctor-" + VERSION;
const SLOW_MS = 3500; // how long to wait for the network before using the saved copy
// The 3D engine bay (3d/engine-bay.js) is not precached: weak phones never use it, and it is cached
// the first time it loads. Offline before that, the flat drawing is shown instead.
const FILES = [
  "./",
  "index.html",
  "ui/caylor-ui.css",
  "ui/support.js",
  "style.css",
  "migrate.js",
  "parts.js",
  "backup.js",
  "share.js",
  "bay.js",
  "app.js",
  "features.js",
  "roadside.js",
  "sounds.js",
  "extras.js",
  "vehicles.json",
  "theme.js",
  "fonts/inter-latin-wght-normal.woff2",
  "causes.json",
  "guides.json",
  "specs.json",
  "codes.json",
  "glossary.json",
  "fonts/montserrat-latin-wght-normal.woff2",
  "model.json",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  // Reminders: app.js opens event.ics?d=<calendar text>. Answering with a
  // real text/calendar file makes the phone offer to add it to Calendar.
  if (url.pathname.endsWith("/event.ics")) {
    const ics = url.searchParams.get("d") || "";
    // Only ever a calendar file the app built: right start, sane size.
    if (!ics.startsWith("BEGIN:VCALENDAR") || ics.length > 10000) {
      event.respondWith(new Response("Not a calendar file", { status: 400 }));
      return;
    }
    event.respondWith(new Response(ics, {
      headers: { "Content-Type": "text/calendar; charset=utf-8", "X-Content-Type-Options": "nosniff" },
    }));
    return;
  }

  // Network first, so you get updates. But on weak signal (one bar at the roadside) don't
  // leave the screen hanging: after a few seconds, answer from the saved copy and let the
  // download finish in the background for next time.
  const fromCache = () => caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match("index.html") : undefined));
  const network = fetch(req).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
    }
    return res;
  });
  event.waitUntil(network.catch(() => {}));
  const slow = new Promise((resolve) => setTimeout(() => fromCache().then(resolve), SLOW_MS));
  event.respondWith(
    Promise.race([network.catch(() => fromCache()), slow.then((hit) => hit || network)])
      .then((res) => res || fromCache())
      .catch(() => fromCache())
      .then((res) => res || Response.error()));
});
