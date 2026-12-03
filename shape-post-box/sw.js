/* Shape Post Box — everything is precached so the game works fully offline.
   Network-first when online (fresh updates), cache fallback offline. */
const CACHE = "shape-post-box-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=1",
  "./config.js?v=1",
  "./app.js?v=1",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./assets/bg-landscape.svg",
  "./assets/bg-portrait.svg",
  "./assets/confetti-1-coral.svg",
  "./assets/confetti-2-sun.svg",
  "./assets/confetti-3-mint.svg",
  "./assets/confetti-4-lavender.svg",
  "./assets/confetti-5-pink.svg",
  "./assets/glow-halo.svg",
  "./assets/hand-hint.svg",
  "./assets/hole-circle-done.svg",
  "./assets/hole-circle.svg",
  "./assets/hole-heart-done.svg",
  "./assets/hole-heart.svg",
  "./assets/hole-square-done.svg",
  "./assets/hole-square.svg",
  "./assets/hole-star-done.svg",
  "./assets/hole-star.svg",
  "./assets/hole-triangle-done.svg",
  "./assets/hole-triangle.svg",
  "./assets/post-box-body-happy.svg",
  "./assets/post-box-body-idle.svg",
  "./assets/post-box-body-open.svg",
  "./assets/post-box-lid.svg",
  "./assets/shape-circle.svg",
  "./assets/shape-heart.svg",
  "./assets/shape-shadow.svg",
  "./assets/shape-square.svg",
  "./assets/shape-star.svg",
  "./assets/shape-triangle.svg",
  "./assets/tap-ring.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(ASSETS.map((u) =>
        fetch(new Request(u, { cache: "reload" })).then((res) => { if (res.ok) return cache.put(u, res); }).catch(() => {})
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(req, clone));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: false }).then((hit) => hit || caches.match(req, { ignoreSearch: true })))
  );
});
