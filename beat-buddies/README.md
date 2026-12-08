# Beat Buddies

Drum machine, rainbow synth and two sing-along nursery rhymes for Liam (toddler, bilateral cochlear implants).
Built from Remy's design hand-off (`/workspace/beat-buddies/`: NOTES.md, mockups, 203 SVGs, melodies.json).
Best on a tablet in landscape; portrait works too.

- **Web:** https://beat-buddies-paul.web.app (Firebase Hosting site `beat-buddies-paul`, project `beach-bubble-pop-paul`)
- **Android:** `../android/beat-buddies/` (Capacitor, `com.paulaxisa.beatbuddies`)

## What's in it
- **Home:** three doors (Drums, Synth, Sing-along). Pip waves; tap the little band at the bottom for a sound.
- **Drums:** six animal pads (Bongos, Drum, Shaker, Cymbals, Tambourine, Woodblock) with squash-bop, colour bloom,
  two ripple rings and sparkles. Magic-beat toggle (top right) plays a quiet frog/chick/elephant/chick loop at 50 %.
- **Synth:** eight rainbow keys C to C' with note bubbles and a slide strip (toggle top right). Keys stay down while held.
- **Sing-along:** picture cards (star = Twinkle, boat = Row). First tap previews, second tap (or Pip) starts.
  The next key glows and Pip points at it. Any tap (any key, or the scene) plays the song's correct next note.
  No tap for 4 s and the song plays on by itself at its own tempo (rests included) until Liam taps again.
  Twinkle: 42 taps, the big star grows and a phrase star lights after each line. Row: 19 taps (each "merrily" is one
  tap that rolls three notes), the boat rows across. A 3.5 s celebration ends the song, then the picker with the other card bouncing.
- **Names:** note letters and instrument names are shown (Paul's deliberate exception to the no-text rule). They're
  part of the SVG art; the parent setting swaps to the unlabelled art.

## Audio
Web Audio, all synthesised (`audio.js`). Sound ON by default. Chain: voices -> 4 kHz low-pass -> compressor
(-18 dB, 20:1) -> master gain 0.25 x volume (40-100 %, default 70 %) -> hard -12 dBFS ceiling (WaveShaper clamp).
The AudioContext (`latencyHint: "interactive"`) is created/resumed on the first touch, and each sound is started inside
`pointerdown` before any visual work.

## Grown-up settings
Press and hold Pip on Home for 3 s. Sound, volume, soften highs, names on/off, keyboard (8 keys / 4x2 big),
magic-beat tempo 60/72/84, song speed, glow & pointing, plays-on delay (off/3/4/6/8 s), session timer
(Pip gets sleepy and the screen dims over 20 s, then Home), calm mode, vibration. A one-time volume check with a
grown-up shows on first launch. Settings are saved on the device (`localStorage` "bb.settings").

## Layouts
- Landscape synth: 8 keys 112x420 (tap columns 124 wide). Below the 180 px guideline in width, so there's a
  4x2 big-key option (232x300 keys, `key-big-*` art generated in Remy's style). Needs a real-tablet test with Liam.
- Portrait: synth uses Remy's 2x4 wide keys (340x200); sing-along uses 4x2 big keys (171x221).

## Test
```bash
cd beat-buddies && python3 -m http.server 8977 --bind 127.0.0.1
node test/e2e.mjs      # headless Chrome; screenshots to /workspace/beat-buddies-shots/
```
