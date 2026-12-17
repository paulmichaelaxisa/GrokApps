# Number Train

Counting game for Liam (toddler, bilateral cochlear implants): tap any animal and it hops onto the next glowing seat of the train,
the seat plate and a pip on the hanging sign light up, and a warm voice says the count with a soft rising chime. When the target
is full the train cheers, steam puffs and stars float up, then the loco pulls it away and the next target rolls in.
No wrong answers, no timers Liam can see, no text in the kid UI. Best on a tablet in landscape.
Built from Remy's design hand-off (`/workspace/number-train/`: SPEC.md, mockups, 178 SVGs + manifest.json).

- **Web:** [number-train-paul.web.app](https://number-train-paul.web.app) (Firebase Hosting site `number-train-paul`, project `beach-bubble-pop-paul`)
- **Android:** `../android/number-train/` (Capacitor, `com.paulaxisa.numbertrain`)

## What's in it
- **Home:** title, rainbow arc of numerals 1–10 (tap one to hear it), the cheering hero train (tap the loco for a toot), one big Play button.
- **1.1.0 — animals match the number (Paul, 17 Dec 2026):** when a target N is presented, the bottom tray shows exactly N animal cards
  (1 → 1 animal, 2 → 2, … 10 → 10). 1–5: one centred row of full-size cards. 6–10: two rows laid out as a ten-frame (5 on top, N−5 below),
  cards scaled to 0.53. A card whose animal has boarded stays as its dotted outline and is **not** refilled, so the animals on the cards plus
  the animals on the train always add up to N; tapping an empty outline does nothing. Previously the tray always showed 5 cards and refilled.
- **Play:** default range 1–10. Targets 1–5 use one carriage (pitch 160); 6–10 use two carriages (5 + N−5, pitch 88) and the sign shows
  pips as a 5 + N ten-frame. Any card boards the lowest open seat (800 ms hop with a soft arc); a tap during a hop is queued (max 1),
  more are gently ignored. The card shows a dotted outline after its animal boards (1.1.0: no refill). Tap a seated animal: bounce + its number, softly. Tap a plate or the sign:
  the number. Tap the loco: toot + steam. After 12 s idle the next-seat glow pulses and the first card wiggles once (no sound).
- **Celebration (3.5 s):** cheering animals, bouncing carriages, loco cheer, steam, floating stars, big numeral with N stars below,
  spoken "N!" + 3-note flourish, then the train rolls off right and the next target rolls in (Sequential 1→10→1, Random, or Focus).
- **Motion:** nothing above 3 Hz; glows pulse at 0.5 Hz. OS Reduce Motion: hops become 0.25 s fade-slides, no drifting clouds, static glows.

## Audio
Web Audio (`audio.js`). Voice clips in `audio/`: "one" … "ten" plus a celebratory "One!" … "Ten!", en-AU-NatashaNeural (neural TTS,
one consistent speaker), slowed, low-passed at 4 kHz, trimmed, 12 ms fade-in, peak −14 dBFS, 24 kHz mono WAV (pre-decoded on load,
no MP3 priming delay). Chime = synthesised soft bell, one pentatonic step higher per seat (G4 … E6). Chain: voice + chime buses →
4 kHz low-pass → limiter → master (−6 dB in calm mode) → hard −12 dBFS ceiling (sample clamp). The AudioContext is created on load
(`latencyHint: "interactive"`) and resumed on the first touch; the tap sound starts inside `pointerdown`.
Sound modes: Voice + Chime (default), Voice, Chime, Off. A family recording could replace `audio/*.wav` later (same names).

## Grown-up settings
Press and hold the sun (top right) for 3 s; a ring fills, releasing early cancels, a short tap only sparkles. Number range (1–10 default /
1–5), Play style (Tap / Tap + Drag), Which number next (Sequential / Random / Focus one number 1–10), Sound, Calm mode, Gentle haptics,
Session timer (Off / 10 / 15 / 20 / 30 min: soft chime, the train rolls home; never mid-hop), plus a sound check.
Saved on the device (`localStorage` "nt.settings"). A one-time volume reminder for grown-ups shows on first launch.

## Test
```bash
cd number-train && python3 -m http.server 8978 --bind 127.0.0.1
node test/e2e.mjs      # headless Chrome; screenshots to /workspace/number-train-shots/
```
After changing assets or audio, run `python3 tools/build-index.py` (regenerates `vb.js` and the service-worker precache list).
Font: Baloo 2 Bold (SIL Open Font License 1.1) for the grown-up panel only; game numerals are outlined SVG art.
