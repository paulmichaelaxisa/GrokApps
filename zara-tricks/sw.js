/* Zara's Tricks — everything (including animated video clips) is precached so the app works fully offline.
   Network-first when online (fresh updates), cache fallback offline with HTTP Range support for video. */
const CACHE = "zara-tricks-v1.1.0";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=2",
  "./logic.js",
  "./app.js?v=2",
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
  "./audio/zara_rope_chew_02.wav",
  "./video/zara_idle.mp4",
  "./video/zara_play.mp4",
  "./video/zara_sit.mp4",
  "./video/zara_lie.mp4",
  "./video/zara_sleep.mp4",
  "./video/zara_jump.mp4",
  "./video/zara_shake.mp4",
  "./video/zara_stand.mp4",
  "./video/zara_pet.mp4"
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

async function respondWithRange(req, res) {
  const range = req.headers.get("range");
  if (!range || !res) return res;
  const buf = await res.arrayBuffer();
  const total = buf.byteLength;
  const m = /bytes=(d+)-(d*)/.exec(range);
  if (!m) return new Response(buf, { status: 200, headers: res.headers });
  const start = Number(m[1]);
  const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  if (start >= total || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + total } });
  }
  const chunk = buf.slice(start, end + 1);
  const headers = new Headers(res.headers);
  headers.set("Content-Range", "bytes " + start + "-" + end + "/" + total);
  headers.set("Content-Length", String(chunk.byteLength));
  headers.set("Accept-Ranges", "bytes");
  return new Response(chunk, { status: 206, statusText: "Partial Content", headers });
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const hasRange = event.request.headers.has("range");

  event.respondWith((async () => {
    if (hasRange) {
      // Serve cached videos cleanly with 206 Partial Content when offline or already cached
      const cached = await caches.match(event.request.url);
      if (cached) {
        try {
          const net = await fetch(event.request);
          if (net && (net.ok || net.status === 206)) return net;
        } catch (e) { /* offline -> serve range from cache */ }
        return respondWithRange(event.request, cached);
      }
      return fetch(event.request);
    }

    try {
      const res = await fetch(event.request);
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
      }
      return res;
    } catch (e) {
      const hit = await caches.match(event.request, { ignoreSearch: false });
      return hit || caches.match("./index.html");
    }
  })());
});
