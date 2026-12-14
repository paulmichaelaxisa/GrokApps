# Shape Post Box

Toddler tablet game for Liam (deaf, bilateral cochlear implants). Drag the chunky circle, square and triangle into the matching holes of a smiling post box. A right drop squash-bounces, glows and wiggles the box; a wrong drop just slides the shape back (no fail state). When all three are in, the lid pops, the shapes tumble out and soft confetti falls, then the next round starts by itself.

Design and art by Remy (design hand-off SPEC v1). Tap and drag only, no text, nothing flashes faster than ~3 changes a second, background `#FBEFD8`. Visual feedback is primary; sound is an optional extra.

## Home button (1.1.1)

While a level is playing (including celebrations) a 68 px house button sits in the top-left corner. A tap returns to the level picker, stops the level (cancels drags, celebration timers, confetti and hints, closes the lid) and highlights the last-played tile. It is hidden on the picker. Android hardware back does the same during a level: starting a level adds one history entry, which back pops. On the picker, back keeps its old behaviour (leaves the app).

## Levels (1.1.0, Remy's Levels v2 hand-off)

A picture-only level select shows on launch (last-played tile highlighted, never auto-started). A tap on a tile starts that level and it repeats endlessly. Changing level during play is a grown-up action: hold the top-right corner 2 s and tap the levels icon.

| Tile | Level | Holes | Notes |
|---|---|---|---|
| classic | circle, square, triangle | 3 | v1 |
| five shapes | v1 star/heart rotation | 3 | Resting (moon badge) until the parent shape-count switch is on or 5 classic rounds are done; still playable |
| more shapes | 10-shape pool (adds oval, diamond, hexagon, crescent, pentagon) | 4 at 190 px pitch, 160 px pieces | At least 2 new shapes a round; never circle/oval, square/diamond, hexagon/pentagon, circle/hexagon, square/crescent or heart/pentagon together; least-used shapes picked first |
| numbers | 1-5 numerals with pips | 3, ascending | Shuffle-bag of the 10 triples, no back-to-back repeat. Celebration: the numerals tumble out and light their pips one every 450 ms (400 ms stagger) |
| letters | L I A M | 4, fixed name order | Celebration: the letters line up spelling LIAM at 1.4x, sway at 0.7 Hz for about 6 s, then go back to shuffled slots |

4-slot snap rules: accept 84 px, magnet 130 px, glow 115 px, finger offset 22 px. 16:10 and wider screens use bg-landscape-wide.svg.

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
| `level2` | `false` | Level 2: all five shapes (star, heart added); each round shows 3 holes, rotating so every shape appears equally. Now wakes the five-shapes tile; it also wakes after 5 classic rounds. |
| `hint` | `true` | Animated hand hint after 2.5 s (first) / 8 s idle. |

For testing only, `?dev=1&sound=1&haptics=0&parentGate=0&level2=1&hint=0` overrides the flags, and `&level=classic|five|more|numbers|letters` skips the level select.

## Tests

```bash
cd shape-post-box && python3 -m http.server 8765 --bind 127.0.0.1 &
node test/e2e-home.mjs    # home button + back navigation
node test/e2e-levels.mjs  # level select + new levels, fit checks, offline
node test/e2e.mjs      # needs puppeteer-core (PUPPETEER_CORE=/path/to/puppeteer-core) and Chrome
```

Android wrapper: [`android/shape-post-box/`](../android/shape-post-box/) (`com.paulaxisa.shapepostbox`).
