# Zara's Tricks

Tap-only app for Liam starring the family dog Zara (Rhodesian Ridgeback). At home Zara lies down playing with her rope toy, with a gentle idle motion.
Seven picture-only buttons (Play with rope, Sit, Lie down, Sleep, Jump, Shake hands, Stand) each make her do that trick:
500 ms crossfade in, hold for 3 s (Sleep 5 s), a short happy moment, then a 500 ms crossfade back to rope play.
The Play button gives a 1.9 s rope-chew reaction. Tapping Zara gives a gentle 1.2 s reaction.
The selected button gets a calm green ring. Built from Remy's design hand-off (`/workspace/zara-avatar/`: APP_SPEC.md, mockups, poses, buttons).

- **Web:** [zara-tricks-paul.web.app](https://zara-tricks-paul.web.app)
- **App Tester:** [1.0.0](https://appdistribution.firebase.google.com/testerapps/1:932049614164:android:2700f9d2fb4506547d84c1/releases/4ina7dum8vsv8) (family group)
- **Android:** `../android/zara-tricks/` (Capacitor, `com.paulaxisa.zaratricks`, versionCode 1)

## Liam rules
- No text outside the grown-up panel, tap only, no fail states.
- While a trick is playing, extra taps are ignored, and a new action can never start more often than every 350 ms.
- Buttons are 144 dp on a 1280×800 tablet and 120 dp on 1024×768. On landscape phones Zara moves to the left and the buttons go on the right (120 dp at 844×390).
  Smaller landscape phones drop to about 92–103 dp. Portrait uses a two-column grid, scrolling only if needed.
- Background #FBEFD8. Landscape tablet first; works in portrait and on phones. The Android app allows any orientation (fullUser).

## Grown-up panel
Hold the small lock in the top corner for 3 s (top right; top left on landscape phones so it never covers a button).
Sound on/off, volume (default 50%), reduce motion, choose which buttons show (at least one), reset (with confirm), Done.
Settings are saved on the device (`localStorage` "zara-tricks-settings-v1").

## Audio
Original synthesised sounds (`tools/make_audio.py`): happy bark, soft woof, two rope-chew sounds.
Low-passed at 4 kHz, peaks at −12 dBFS, 100 ms fades. Sit, Jump, Shake hands and Stand get the happy bark; Lie down, Sleep, Play and petting get the soft woof.
A quiet chew plays now and then while she plays with the rope. Only one sound plays at a time.

## Artwork
`tools/fix_art.py` prepares the cutouts: the pale patch in Zara's mouth in the rope-play image is softened, the hard floor shadow is removed,
and the cut-off front paw in the sitting image is faded softly. Images are WebP.

## Test
```bash
node --test test/unit.test.mjs
node test/e2e.mjs   # needs a server: python3 -m http.server 8991
```
