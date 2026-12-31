/* Zara's Tricks — everything is precached so the app works fully offline.
   Network-first when online (fresh updates), cache fallback offline. */
const CACHE = "zara-tricks-v1.0.0";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=1",
  "./logic.js?v=1",
  "./app.js?v=1",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./art/zara_play.webp",
  "./art/zara_sit.webp",
  "./art/zara_lie.webp",
  "./art/zara_sleep.webp",
  "./art/zara_jump.webp",
  "./art/zara_shake.webp",
  "./art/zara_stand.webp",
  "./art/btn_play.webp",
  "./art/btn_sit.webp",
  "./art/btn_lie.webp",
  "./art/btn_sleep.webp",
  "./art/btn_jump.webp",
  "./art/btn_shake.webp",
  "./art/btn_stand.webp",
  "./audio/zara_bark_happy.wav",
  "./audio/zara_woof_soft.wav",
  "./audio/zara_rope_chew_01.wav",
  "./audio/zara_rope_chew_02.wav"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k.startsWith("zara-tricks-")).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: false }).then((hit) => hit || caches.match("./index.html")))
  );
});
