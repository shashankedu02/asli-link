// Offline support for Asli Link. The page and its data are cached when the service worker installs, so the
// checker opens and works with no network. Requests are answered from the network first (so updates arrive as soon
// as you are online) and fall back to the cache. Nothing a person pastes goes through here: checks never make a request.

const CACHE = "asli-link-v3";
const FILES = [
  "./",
  "manifest.webmanifest",
  "static/app.js",
  "static/asli.js",
  "static/report.js",
  "static/unicode_tables.js",
  "static/styles.css",
  "static/icons/icon-192.png",
  "static/icons/icon-512.png",
  "static/data/registry/entities.json",
  "static/data/registry/observed_bank_in.json",
  "static/data/wording/signals.json",
  "static/data/psl/public_suffix_list.dat",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          // A shared message arrives as ?text=...; never keep that in the cache, store the page under its bare address.
          const url = new URL(request.url);
          const key = request.mode === "navigate" ? new Request(url.origin + url.pathname) : request;
          caches.open(CACHE).then((cache) => cache.put(key, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match("./", { ignoreSearch: true })),
      ),
  );
});
