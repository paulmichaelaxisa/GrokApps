# GrokApps

Web apps (and their Android wrappers) built with Grok for Paul Axisa.

Open any app from the [hub page](https://raw.githack.com/paulmichaelaxisa/GrokApps/main/index.html), or use the links below. For a phone, open the preview link and use Add to Home Screen. Service workers need HTTP(S), so don’t open the files as `file://`.

## Apps

### [Project Rehearsal](./project-rehearsal/)

Flight simulator for delivery PMs — rehearse the room before steering.

- **Flow:** One-tap scenario (or paste artefacts) → timed room dialogue → debrief
- **API key:** A built-in key is used by default. Settings ⚙️ can override it on this device (`localStorage`: `project-rehearsal-xai-key`). Browser calls api.x.ai directly.
- **PWA:** Installable shell

**Preview:** [raw.githack](https://raw.githack.com/paulmichaelaxisa/GrokApps/main/project-rehearsal/index.html)

### [Daily Learn](./daily-learn/)

Mobile-first PWA for unique educational micro-lessons with quizzes. Remembers the current lesson, position, quiz answers and recent topics across launches. Settings can override the built-in xAI key.

**Preview:** [raw.githack](https://raw.githack.com/paulmichaelaxisa/GrokApps/main/daily-learn/index.html)

**Android:** package `com.paulaxisa.dailylearn` (see [`android/daily-learn/`](./android/daily-learn/)). Current App Tester build: [Daily Learn 1.1](https://appdistribution.firebase.google.com/testerapps/1:932049614164:android:ebe770aa36c255287d84c1/releases/7g8l40mo01aog).

### [Liam Words](./liam-words/)

Phone-first PWA for toddler word practice: picture-book art, bundled Australian-English audio, and in-app Auslan Signbank videos (CC BY-NC-ND 4.0, auslan.org.au). 50 words, each in a category besides All (Fruit, Food & Drink, Shapes, Colours, Family, Animals, Vehicles, Toys & Play, Clothes, Routines, Actions, Talking).

**Preview:** [raw.githack](https://raw.githack.com/paulmichaelaxisa/GrokApps/main/liam-words/index.html)

**Firebase hosting:** [liam-words-paul.web.app](https://liam-words-paul.web.app)

**Android:** package `com.paulaxisa.liamwords` (see [`android/liam-words/`](./android/liam-words/)). Current App Tester build: [Liam Words 1.11](https://appdistribution.firebase.google.com/testerapps/1:932049614164:android:827b9c77532a2b267d84c1/releases/7c20mbnb7jrho).

### [Sleepy Kitten](./sleepy-kitten/)

Turn-taking voice game for Liam: Dad's voice stirs the sleeping kitten, a glow says "your turn", and Liam's reply wakes it up for a happy wiggle (longer sounds, bigger wiggle). Listens for voices only (claps, bangs and steady TV are ignored), loudness and timing only, all on the phone. Since 1.1.0 there are four more voice games as picture tabs: Copycat Puppy, Big Balloon, Sound Garden and Sky Balloon. Grown-up settings: hold the top-right corner for 2 s. Art by Remy.

**Firebase hosting:** [sleepy-kitten-paul.web.app](https://sleepy-kitten-paul.web.app)

**Android:** package `com.paulaxisa.sleepykitten` (see [`android/sleepy-kitten/`](./android/sleepy-kitten/)). Current App Tester build: [Sleepy Kitten 1.2.0](https://appdistribution.firebase.google.com/testerapps/1:932049614164:android:072a800c20adea717d84c1/releases/32tkj3j6up8t8).

### [Beach Bubble Pop](./beach-bubble-pop/)

Toddler bubble-popping beach game. Tap or drag to pop bubbles; the phone vibrates on a pop.

**Preview:** [raw.githack](https://raw.githack.com/paulmichaelaxisa/GrokApps/main/beach-bubble-pop/index.html)

**Firebase hosting:** [beach-bubble-pop-paul.web.app](https://beach-bubble-pop-paul.web.app)

**Android:** package `com.paulaxisa.beachbubblepop` (see [`android/beach-bubble-pop/`](./android/beach-bubble-pop/)).

### [Shape Post Box](./shape-post-box/)

Toddler drag-and-match game for Liam: post the chunky circle, square and triangle into the smiling post box. A wrong drop just slides back, a right one squash-bounces and wiggles the box, and a full box pops its lid with soft confetti. No text, visual feedback first. Grown-up settings (sound, vibration, Level 2 with star and heart, hint): hold the top-right corner for 2 s. Art by Remy.

**Firebase hosting:** [shape-post-box-paul.web.app](https://shape-post-box-paul.web.app)

**Android:** package `com.paulaxisa.shapepostbox` (see [`android/shape-post-box/`](./android/shape-post-box/)). Current App Tester build: [Shape Post Box 1.1.1](https://appdistribution.firebase.google.com/testerapps/1:932049614164:android:32a727f45d68690f7d84c1/releases/56ut7qiv9q0do).

### [Hop Hop](./hop-hop/)

Toddler tap-to-jump game for Liam: a pink bunny trots across the meadow, and one tap anywhere makes her do a big floaty hop over a log, puddle, sleepy hedgehog or mushroom. Each clean hop sends a smiling star into the jar; five stars bring a calm celebration and the scene changes (meadow, beach, night, round again). No fail state (a late tap is a soft bump and tumble), no text. Grown-up settings (sound, vibration, hint): hold the top-right corner for 2 s. Art by Remy.

**Firebase hosting:** [hop-hop-paul.web.app](https://hop-hop-paul.web.app)

**Android:** package `com.paulaxisa.hophop` (see [`android/hop-hop/`](./android/hop-hop/)). Current App Tester build: [Hop Hop 1.0.0](https://appdistribution.firebase.google.com/testerapps/1:932049614164:android:40f45eb8bcfed2e57d84c1/releases/5qsp26bvj0djg).

### [Beat Buddies](./beat-buddies/)

Drum machine, rainbow synth and two sing-along nursery rhymes for Liam, best on a tablet in landscape. Three doors: Drums (six animal pads with squash-bop and colour ripples, plus an optional steady magic beat), Synth (eight rainbow keys C to C' with note bubbles and a slide strip) and Sing-along (Twinkle and Row: the next key glows, Pip points, any tap plays the right note, and after 4 s without a tap the song plays on by itself; celebration at the end). Note letters and instrument names are shown (parent setting to hide them). Sound on by default, capped at -12 dBFS with a 4 kHz low-pass. Grown-up settings: hold Pip on Home for 3 s. Art by Remy.

**Firebase hosting:** [beat-buddies-paul.web.app](https://beat-buddies-paul.web.app)

**Android:** package `com.paulaxisa.beatbuddies` (see [`android/beat-buddies/`](./android/beat-buddies/)). Current App Tester build: [Beat Buddies 1.0.0](https://appdistribution.firebase.google.com/testerapps/1:932049614164:android:bf1e81daf73f03d97d84c1/releases/5erbg1d68ovoo).

### [Number Train](./number-train/)

Counting game for Liam, best on a tablet in landscape: tap any animal and it hops onto the next glowing seat of the train, the seat plate and a pip on the hanging sign light up, and a warm voice counts with a soft rising chime. Targets 1 to 10 (one carriage up to 5, two carriages for 6 to 10 with a 5 + N pip frame); a full train cheers, then rolls off and the next number rolls in. No wrong answers, no text. Sound capped at -12 dBFS with a 4 kHz low-pass. Grown-up settings: hold the sun for 3 s. Art by Remy.

**Firebase hosting:** [number-train-paul.web.app](https://number-train-paul.web.app)

**Android:** package `com.paulaxisa.numbertrain` (see [`android/number-train/`](./android/number-train/)). Current App Tester build: [Number Train 1.0.0](https://appdistribution.firebase.google.com/testerapps/1:932049614164:android:794c016b8f7c4d497d84c1/releases/6847eq4j6hd8g).

### [Chess Coach](./chess-coach/)

Chess against an on-device engine at four difficulty levels. Level 1 (Learner) shows a hint on every turn and explains the strategy behind it, grades your move, and explains its own moves; Levels 2–4 (Casual, Club, Strong) play progressively harder with hints on request. Full rules, saved game, undo, flip, play either colour, works offline.

**Preview:** [raw.githack](https://raw.githack.com/paulmichaelaxisa/GrokApps/main/chess-coach/index.html)

**Android:** package `com.paulaxisa.chesscoach` (see [`android/chess-coach/`](./android/chess-coach/)).

### [Animal Parade](./animal-parade/)

Toddler PWA: a short parade of animals, with zoom reactions and no immediate repeats.

**Preview:** [raw.githack](https://raw.githack.com/paulmichaelaxisa/GrokApps/main/animal-parade/index.html)

### [Car Window Peek](./car-window-peek/)

Toddler PWA: a NSW→QLD car-window scroll. Tap the things you see; drag the clouds.

**Preview:** [raw.githack](https://raw.githack.com/paulmichaelaxisa/GrokApps/main/car-window-peek/index.html)

### [BBQ Dashboard](./bbq-dashboard/)

Barbecue timing dashboard: heat, lid, and per-item timers. Optional custom art can be dropped into `bbq-dashboard/assets/` (see the README there).

**Preview:** [raw.githack](https://raw.githack.com/paulmichaelaxisa/GrokApps/main/bbq-dashboard/index.html)

## Android builds

Capacitor 7 wrappers live under [`android/`](./android/). They are the source used to sign APKs for Firebase App Tester. Copied `www/` assets, `node_modules`, build output, release keystores and `keystore.properties` are not in git — see each app’s README for the copy step and how to point a local keystore at the build.

Use the same release keystore for every update of an app. Signing keys stay only on the build machine.

## GitHub Pages

If Pages is enabled for this repo (Deploy from a branch, folder `/` at the root), the hub is `/` and each app is at `/project-rehearsal/`, `/daily-learn/`, `/liam-words/`, and so on.

## License

Content and code in this repo unless noted otherwise. Auslan Signbank videos in Liam Words remain CC BY-NC-ND 4.0, © Auslan Signbank.

### [Smart Home](./smart-home/)

Custom smart-home dashboard. Phase 1 controls a TP-Link HS110 plug straight from the phone over home Wi-Fi (no hub, no cloud): on/off, live watts, daily/monthly kWh with charts, add by discovery or IP. Android only (raw sockets); the web build is a demo.

**Demo preview:** [raw.githack](https://raw.githack.com/paulmichaelaxisa/GrokApps/main/smart-home/index.html?demo=1)

**Android:** package `com.paulaxisa.smarthome` (see [`android/smart-home/`](./android/smart-home/)).
