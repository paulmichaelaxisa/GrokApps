/* Shape Post Box — everything is precached so the game works fully offline.
   Network-first when online (fresh updates), cache fallback offline. */
const CACHE = "shape-post-box-v2";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=2",
  "./config.js?v=2",
  "./app.js?v=2",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./assets/badge-moon.svg",
  "./assets/bg-landscape-wide.svg",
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
  "./assets/hole-crescent-done.svg",
  "./assets/hole-crescent.svg",
  "./assets/hole-diamond-done.svg",
  "./assets/hole-diamond.svg",
  "./assets/hole-heart-done.svg",
  "./assets/hole-heart.svg",
  "./assets/hole-hexagon-done.svg",
  "./assets/hole-hexagon.svg",
  "./assets/hole-letter-A-done.svg",
  "./assets/hole-letter-A.svg",
  "./assets/hole-letter-I-done.svg",
  "./assets/hole-letter-I.svg",
  "./assets/hole-letter-L-done.svg",
  "./assets/hole-letter-L.svg",
  "./assets/hole-letter-M-done.svg",
  "./assets/hole-letter-M.svg",
  "./assets/hole-num-1-done.svg",
  "./assets/hole-num-1.svg",
  "./assets/hole-num-2-done.svg",
  "./assets/hole-num-2.svg",
  "./assets/hole-num-3-done.svg",
  "./assets/hole-num-3.svg",
  "./assets/hole-num-4-done.svg",
  "./assets/hole-num-4.svg",
  "./assets/hole-num-5-done.svg",
  "./assets/hole-num-5.svg",
  "./assets/hole-oval-done.svg",
  "./assets/hole-oval.svg",
  "./assets/hole-pentagon-done.svg",
  "./assets/hole-pentagon.svg",
  "./assets/hole-square-done.svg",
  "./assets/hole-square.svg",
  "./assets/hole-star-done.svg",
  "./assets/hole-star.svg",
  "./assets/hole-triangle-done.svg",
  "./assets/hole-triangle.svg",
  "./assets/level-tile-classic.svg",
  "./assets/level-tile-five-shapes.svg",
  "./assets/level-tile-letters.svg",
  "./assets/level-tile-more-shapes.svg",
  "./assets/level-tile-numbers.svg",
  "./assets/pip-glow.svg",
  "./assets/post-box-body-happy.svg",
  "./assets/post-box-body-idle.svg",
  "./assets/post-box-body-open.svg",
  "./assets/post-box-lid.svg",
  "./assets/shape-circle.svg",
  "./assets/shape-crescent.svg",
  "./assets/shape-diamond.svg",
  "./assets/shape-heart.svg",
  "./assets/shape-hexagon.svg",
  "./assets/shape-letter-A-happy.svg",
  "./assets/shape-letter-A.svg",
  "./assets/shape-letter-I-happy.svg",
  "./assets/shape-letter-I.svg",
  "./assets/shape-letter-L-happy.svg",
  "./assets/shape-letter-L.svg",
  "./assets/shape-letter-M-happy.svg",
  "./assets/shape-letter-M.svg",
  "./assets/shape-num-1-happy.svg",
  "./assets/shape-num-1-lit.svg",
  "./assets/shape-num-1.svg",
  "./assets/shape-num-2-happy.svg",
  "./assets/shape-num-2-lit.svg",
  "./assets/shape-num-2.svg",
  "./assets/shape-num-3-happy.svg",
  "./assets/shape-num-3-lit.svg",
  "./assets/shape-num-3.svg",
  "./assets/shape-num-4-happy.svg",
  "./assets/shape-num-4-lit.svg",
  "./assets/shape-num-4.svg",
  "./assets/shape-num-5-happy.svg",
  "./assets/shape-num-5-lit.svg",
  "./assets/shape-num-5.svg",
  "./assets/shape-oval.svg",
  "./assets/shape-pentagon.svg",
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
