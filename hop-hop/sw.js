/* Hop Hop — everything is precached so the game works fully offline.
   Network-first when online (fresh updates), cache fallback offline. */
const CACHE = "hop-hop-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=1",
  "./config.js?v=1",
  "./app.js?v=1",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./assets/bg-beach-far.svg",
  "./assets/bg-beach-ground.svg",
  "./assets/bg-beach-mid.svg",
  "./assets/bg-beach-sky.svg",
  "./assets/bg-meadow-far.svg",
  "./assets/bg-meadow-ground.svg",
  "./assets/bg-meadow-mid.svg",
  "./assets/bg-meadow-sky.svg",
  "./assets/bg-night-far.svg",
  "./assets/bg-night-ground.svg",
  "./assets/bg-night-mid.svg",
  "./assets/bg-night-sky.svg",
  "./assets/bg-portrait-beach-far.svg",
  "./assets/bg-portrait-beach-ground.svg",
  "./assets/bg-portrait-beach-mid.svg",
  "./assets/bg-portrait-beach-sky.svg",
  "./assets/bg-portrait-meadow-far.svg",
  "./assets/bg-portrait-meadow-ground.svg",
  "./assets/bg-portrait-meadow-mid.svg",
  "./assets/bg-portrait-meadow-sky.svg",
  "./assets/bg-portrait-night-far.svg",
  "./assets/bg-portrait-night-ground.svg",
  "./assets/bg-portrait-night-mid.svg",
  "./assets/bg-portrait-night-sky.svg",
  "./assets/bunny-cheer.svg",
  "./assets/bunny-jump.svg",
  "./assets/bunny-run-1.svg",
  "./assets/bunny-run-2.svg",
  "./assets/bunny-run-3.svg",
  "./assets/bunny-run-4.svg",
  "./assets/bunny-tumble.svg",
  "./assets/confetti-1-coral.svg",
  "./assets/confetti-2-sun.svg",
  "./assets/confetti-3-mint.svg",
  "./assets/confetti-4-lavender.svg",
  "./assets/confetti-5-pink.svg",
  "./assets/glow-halo.svg",
  "./assets/ground-shadow.svg",
  "./assets/hand-hint.svg",
  "./assets/heart-soft.svg",
  "./assets/jar-0.svg",
  "./assets/jar-1.svg",
  "./assets/jar-2.svg",
  "./assets/jar-3.svg",
  "./assets/jar-4.svg",
  "./assets/jar-5.svg",
  "./assets/obstacle-hedgehog.svg",
  "./assets/obstacle-log.svg",
  "./assets/obstacle-mushroom.svg",
  "./assets/obstacle-puddle.svg",
  "./assets/star-sparkle.svg",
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
