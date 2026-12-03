# Shape Post Box

Toddler tablet game for Liam (deaf, bilateral cochlear implants). Drag the chunky circle, square and triangle into the matching holes of a smiling post box. A right drop squash-bounces, glows and wiggles the box; a wrong drop just slides the shape back (no fail state). When all three are in, the lid pops, the shapes tumble out and soft confetti falls, then the next round starts by itself.

Design and art by Remy (design hand-off SPEC v1). Tap and drag only, no text, nothing flashes faster than ~3 changes a second, background `#FBEFD8`. Visual feedback is primary; sound is an optional extra.

- Landscape (1024×768 reference stage) and portrait (768×1024), scaled uniformly and letterboxed.
- 110 px snap radius, 170 px magnet assist, 150 px hole glow, single-pointer drag, shape 28 px above the finger.
- Offline service worker (everything precached). `display: fullscreen`, `orientation: any`.

## Flags (`config.js`)

Each flag is the **default** for that setting. With `parentGate: true` a grown-up can change them in the settings panel (hold the invisible top-right corner for 2 s; icon-only panel; tap outside to close) and the choice is saved on the device (`localStorage` key `spb.settings`).

| Flag | Default | What it does |
|---|---|---|
| `sound` | `false` | Soft synthesised WebAudio chimes. Hooks: `sfx_pickup`, `sfx_hole_near`, `sfx_drop_circle/square/triangle/star/heart`, `sfx_wrong` (silent), `sfx_lid_pop`, `sfx_confetti`. |
| `haptics` | `true` | `navigator.vibrate`: `[30]` on a correct drop, `[40,60,40]` on the lid pop, never faster than every 120 ms. |
| `parentGate` | `true` | Enables the hold-2 s corner zone and the settings panel. When `false` the defaults above are used and there is no panel. |
| `level2` | `false` | Level 2: all five shapes (star, heart added); each round shows 3 holes, rotating so every shape appears equally. Parent switch only, no automatic unlock. |
| `hint` | `true` | Animated hand hint after 2.5 s (first) / 8 s idle. |

For testing only, `?dev=1&sound=1&haptics=0&parentGate=0&level2=1&hint=0` overrides the flags.

## Tests

```bash
cd shape-post-box && python3 -m http.server 8765 --bind 127.0.0.1 &
node test/e2e.mjs      # needs puppeteer-core (PUPPETEER_CORE=/path/to/puppeteer-core) and Chrome
```

Android wrapper: [`android/shape-post-box/`](../android/shape-post-box/) (`com.paulaxisa.shapepostbox`).
