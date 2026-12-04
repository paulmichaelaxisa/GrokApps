# Hop Hop

Toddler tablet game for Liam (deaf, bilateral cochlear implants). A pink bunny trots slowly across the screen. **One tap anywhere** and she does a big floaty hop over the friendly log, puddle, sleepy hedgehog or mushroom. Every clean hop sends a smiling star into the jar (icons only, no numbers). After five stars: a calm celebration, then a gentle crossfade into the next place: meadow, beach, night, then round again.

There is **no fail state**. A late tap (or no tap on a later obstacle) is a soft bump: the bunny goes "o", bounces back, tumbles over and carries on. No star, nothing taken away, no red, no X. The world also eases down to 40% as an obstacle enters the jump window, and the first two obstacles of every scene hop by themselves so it never stalls.

Design and art by Remy (hop-along hand-off, see [DESIGN-NOTES.md](./DESIGN-NOTES.md)). The bunny and obstacles are drawn **1.4x bigger** than in the mockups (Paul's request) so they read well on a tablet. Tap only, no text, nothing flashes faster than ~3 changes a second, background family `#FBEFD8`.

- Landscape preferred (1024×768 reference stage); portrait works (768×1024, drawn at .82). The stage widens (landscape, up to 1800) or grows taller (portrait) to fill the screen, so there are no side bars on 16:10 tablets or tall phones.
- Offline service worker (everything precached). `display: fullscreen`, `orientation: any`.
- The bunny art got 60 units of padding in its `viewBox` (ears and tumble used to be clipped by the art box) and its baked shadow was removed in favour of a ground shadow that stays on the ground while she is in the air.

## How it plays (numbers are game units, landscape scale 1)

| | |
|---|---|
| Trot speed | 100 px/s; 4-frame run cycle 0.65 s |
| Obstacle spacing | 900–1200 px; first one 650 px ahead |
| Hop | 1.4 s in the air: 0.45 s ease-out up, 0.4 s hang, 0.55 s ease-in down; peak 240 px; the world speeds up through the leap (about 620 px of ground) |
| Jump window | computed at start-up from the hop curves for each obstacle (about 190–430 px ahead), so a tap anywhere in it always clears with margin |
| Early tap | a free hop (no star), the obstacle is still ahead |
| Late tap / no tap | soft bump then tumble over (no star, no haptic) |
| Teach | first two obstacles of each scene hop by themselves (with a star) |
| Reward | star pops at the bunny, arcs into the jar in 0.7 s |
| Celebration | after the 5th star: 2 s (cheer hops, soft confetti, hearts, glow behind the jar), then a 1 s crossfade; the jar empties into sparkles |

The scrolling layers are not tileable, so each strip is art + mirrored art + art, which loops without a seam. Parallax: far 25%, mid 50%, ground 100% (calmer during a leap).

## Flags (`config.js`)

Each flag is the **default** for that setting. With `parentGate: true` a grown-up can change them in the settings panel (hold the invisible top-right corner for 2 s; icon-only panel; tap outside to close) and the choice is saved on the device (`localStorage` key `hh.settings`).

| Flag | Default | What it does |
|---|---|---|
| `sound` | `false` | Soft synthesised WebAudio chimes. Hooks: `sfx_jump`, `sfx_star`, `sfx_celebrate`, `sfx_scene` (a bump is silent). |
| `haptics` | `true` | `navigator.vibrate`: `[25]` on a jump, `[30]` when a star lands in the jar, `[40,60,40,60,70]` on the celebration, nothing on a bump; never faster than every 120 ms. |
| `parentGate` | `true` | Enables the hold-2 s corner zone and the settings panel (sound, vibration, hint). When `false` the defaults above are used and there is no panel. |
| `hint` | `true` | Animated hand + tap-ring hint in the sky: 1.2 s after start, and after 6 s idle when an obstacle is in the jump window. |

For testing only, `?dev=1&sound=1&haptics=0&parentGate=0&hint=0` overrides the flags, `&ts=3` runs the game at 3x speed and `&manual=1` stops the animation loop so tests can step it with `HH.advance()` / `HH.trace()`.

## Tests

```bash
cd hop-hop && python3 -m http.server 8765 --bind 127.0.0.1 &
node test/e2e.mjs      # needs puppeteer-core (PUPPETEER_CORE=/path/to/puppeteer-core) and Chrome
```

Covers layout (landscape, portrait, 16:10, tall phone, very wide), sizes vs the mockups, jump windows for every obstacle (edges + middle, collision checked every 1/60 s), free hop, double tap, late-tap bump, no-tap bump, teach hops, the five-hop loop meadow → beach → night → meadow with crossfade, haptic patterns, flicker (brightness sampled in real time), real pointer input, hint, parent gate and panel, settings persistence, rotation, seamless strips and the offline cache list. Screenshots are written to `SHOTS` (default `/workspace/hop-hop-shots/`).

Android wrapper: [`android/hop-hop/`](../android/hop-hop/) (`com.paulaxisa.hophop`).
