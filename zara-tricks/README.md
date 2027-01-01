# Zara's Tricks

Tap-only app for Liam starring the family dog Zara (Rhodesian Ridgeback). At home Zara lies down playing with her rope toy in a seamless animated loop, moving her head, ears, paws and tail.
Seven picture-only buttons (Play with rope, Sit, Lie down, Sleep, Jump, Shake hands, Stand) and tapping Zara herself each play a full animated clip where Zara rises or shifts from her rope-play pose, performs the trick with natural head, leg, paw and tail motion, and returns smoothly to lying with her rope.
The selected button gets a calm green ring. Built from Remy's design hand-off (`/workspace/zara-avatar/`: APP_SPEC.md, mockups, poses, buttons).

- **Web:** [zara-tricks-paul.web.app](https://zara-tricks-paul.web.app) (1.0.0 live; 1.1.0 built and signed locally, awaiting Paul's approval)
- **Android:** `../android/zara-tricks/` (Capacitor, `com.paulaxisa.zaratricks`, versionName 1.1.0, versionCode 30)

## What's new in 1.1.0
- Replaced static crossfading poses with nine 720×540 H.264 animated video clips (`video/zara_*.mp4`, 2.56 MB total) generated from the cleaned Zara cutouts as start, end, and key frames so Zara stays on-model and loops seamlessly back to rope play.
- Service worker (`zara-tricks-v1.1.0`) precaches all nine clips and serves HTTP Range (206) responses from cache so videos play offline.
- Static WebP poses remain as the fallback when **Reduce motion** is turned on in the grown-up panel or OS settings.

## Liam rules
- No text outside the grown-up panel, tap only, no fail states.
- While a trick is playing, extra taps are ignored, and a new action can never start more often than every 350 ms.
- Buttons are 144 dp on a 1280×800 tablet and 120 dp on 1024×768. On landscape phones Zara moves to the left and the buttons go on the right (120 dp at 844×390).
- Background #FBEFD8. Landscape tablet first; works in portrait and on phones. The Android app allows any orientation (fullUser).

## Grown-up panel
Hold the small lock in the top corner for 3 s (top right; top left on landscape phones so it never covers a button).
Sound on/off, volume (default 50%), reduce motion, choose which buttons show (at least one), reset (with confirm), Done.
Settings are saved on the device (`localStorage` "zara-tricks-settings-v1").

## Audio
Original synthesised sounds (`tools/make_audio.py`): happy bark, soft woof, two rope-chew sounds.
Low-passed at 4 kHz, peaks at −12 dBFS, 100 ms fades. Synced to the animated clips. Only one sound plays at a time.

## Test
```bash
node --test test/unit.test.mjs
node test/e2e.mjs   # needs a server: python3 -m http.server 8991
```
