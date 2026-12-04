# Hop Hop — mockup notes

Working folder: `/workspace/hop-along/`. Suggested title: **Hop Hop** (short, easy to say and sign, no reading). “Hop Along” is fine too.

Visual mockups only, for Paul to see how a jumping game could work for Liam (~2y3m, deaf, bilateral cochlear implants). Same style family as Shape Post Box and Feed the Animals. **Not a full Kai build pack, and nothing has been sent.**

## Hero and world
A side-on **pink bunny** (the same toy-pink as the Feed the Animals bunny). Hopping is what a bunny does, and Liam already has puppy tabs in another game. She faces right and stays in the left third of the screen while the world scrolls.

Friendly obstacles, all with faces: a mossy log, a shallow smiling puddle, a sleepy hedgehog, and a spotted mushroom. None are scary or sharp.

Three looping scenes, with parallax sky / far / mid / ground layers:
1. Meadow (warm `#FBEFD8`, pale mint hills)
2. Beach (cream sky, family blues, sand)
3. Night (bedtime lavender, cream moon, **static** soft stars — never black, never twinkling)

A chunky jar in the top-left corner is the only “score.” It holds up to five smiling stars. No text, no numbers, no buttons.

## How it plays (no fail state)
- **One tap anywhere** on the screen makes the bunny jump. There are no buttons. The start mockup shows a hand and tap-rings in empty sky, cancelled on the first touch.
- The bunny runs **slowly**. On a 1024-wide stage, world speed is about **100 px/s** (roughly 10 seconds to cross the screen). The 4-frame hop-run cycle is 0.65 s (about 6 fps) so the bounce stays readable and calm.
- Obstacles are **far apart**: 900–1200 px, so there are 9–12 seconds between jumps. The first one arrives after a short lead-in (~3 s).
- The jump is **generous and floaty**. Peak height 180–200 px (the tallest obstacle, the mushroom, is ~150 px). Total air time **1.4 s** (0.45 s ease-out up, 0.4 s hang, 0.55 s ease-in down). At run speed that covers about 140 px, enough to clear the obstacle with lots of margin. The jump window opens when the obstacle is ~400 px ahead and stays open until it is ~80 px away. Taps while already in the air are ignored (one jump at a time).
- **No lives, no fail, no sad face, no red, no X.** If a jump is late or missed, the bunny does a soft tumble / bounce *over* the obstacle and carries on. The world may ease to 50% for 0.4 s so the recovery stays readable. No star is earned, and nothing is taken away. The face is a small friendly “o,” never sad.
- **Auto-help, so it never stalls.** If there is no tap, the world eases down to ~40% as the obstacle enters the jump window. If there is still no tap 0.4 s before contact, the bunny **auto-jumps**. The first two obstacles of a session can auto-jump a little earlier, as a teach. Play always continues.
- **Reward.** A successful clear pops a smiling star at the bunny. It drifts in an arc into the jar in ~0.7 s. The jar is icon-only. After the 5th star lands: a **2 s** mini celebration (cheer pose, soft confetti circles, a glow behind the jar, a few hearts), then a **1 s** gentle crossfade into the next scene. During the fade the jar empties (stars become sparkles) so the new place starts a fresh five. Scenes loop meadow → beach → night → meadow. No score, no end screen, no timer.

## Motion and safety
Nothing flashes or strobes. Night stars are static; a star in flight does not twinkle. Confetti matches Feed the Animals (soft circles, slow fall, no spin). Scene changes are a slow crossfade, never a hard cut or a full-screen flash. The background never strobes.

Optional extras, same policy as the other Liam games: a short haptic on jump (~25 ms) and on a star landing in the jar (~30 ms), a slightly longer pattern on the celebration; none (or a very soft 8 ms) on a bump. Sound off by default, parent-gated, soft mid register, no speech.

## Assets
- Bunny (shared 320×320 viewBox, feet at y≈276): `bunny-run-1.svg` … `bunny-run-4.svg`, `bunny-jump.svg`, `bunny-tumble.svg`, plus `bunny-cheer.svg` for the celebration.
- Obstacles: `obstacle-log.svg`, `obstacle-puddle.svg`, `obstacle-hedgehog.svg`, `obstacle-mushroom.svg`.
- Reward: `star-sparkle.svg`, `jar-0.svg` … `jar-5.svg`.
- Parallax, three scenes: `bg-{meadow,beach,night}-{sky,far,mid,ground}.svg` (sky is 1024×768; far/mid/ground are 1536 wide so they can scroll). Portrait prefixes: `bg-portrait-…`.
- Shared family pieces: `hand-hint.svg`, `tap-ring.svg`, `glow-halo.svg`, `heart-soft.svg`, `ground-shadow.svg`, `confetti-*.svg`.

Mockups are 2× PNGs in `mockups/`. Dotted or ghost stars on the mid-jump frame are motion annotations. Regenerate with `python3 source/build_assets.py`, then `build_mockups.py` and `build_contact_sheet.py`.
