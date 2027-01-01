# Android wrappers

Capacitor 7 Android projects for the GrokApps that have been wrapped as installable APKs:

| App | Folder | Application ID | Current version |
| --- | --- | --- | --- |
| Liam Words | [`liam-words/`](./liam-words/) | `com.paulaxisa.liamwords` | 1.2 (versionCode 3) |
| Daily Learn | [`daily-learn/`](./daily-learn/) | `com.paulaxisa.dailylearn` | 1.1 (versionCode 2) |
| Sleepy Kitten | [`sleepy-kitten/`](./sleepy-kitten/) | `com.paulaxisa.sleepykitten` | 1.0.2 (versionCode 3) |
| Beach Bubble Pop | [`beach-bubble-pop/`](./beach-bubble-pop/) | `com.paulaxisa.beachbubblepop` | 1.0.2 (versionCode 3) |
| Smart Home | [`smart-home/`](./smart-home/) | `com.paulaxisa.smarthome` | 1.0.2 (versionCode 3) |
| Shape Post Box | [`shape-post-box/`](./shape-post-box/) | `com.paulaxisa.shapepostbox` | 1.1.1 (versionCode 3) |
| Hop Hop | [`hop-hop/`](./hop-hop/) | `com.paulaxisa.hophop` | 1.0.0 (versionCode 1) |
| Beat Buddies | [`beat-buddies/`](./beat-buddies/) | `com.paulaxisa.beatbuddies` | 1.0.0 (versionCode 1) |
| Number Train | [`number-train/`](./number-train/) | `com.paulaxisa.numbertrain` | 1.0.0 (versionCode 1) |
| Chess Coach | [`chess-coach/`](./chess-coach/) | `com.paulaxisa.chesscoach` | 1.0.0 (versionCode 1) |
| AUD ⇄ IDR Converter | [aud-idr-converter/](./aud-idr-converter/) | `com.paulaxisa.audidrconverter` | 1.0.0 (versionCode 1) |
| Zara's Tricks | [zara-tricks/](./zara-tricks/) | `com.paulaxisa.zaratricks` | 1.1.0 (versionCode 30) |

Number Train 1.0.0 is on App Tester for the `family` group: [release 6847eq4j6hd8g](https://appdistribution.firebase.google.com/testerapps/1:932049614164:android:794c016b8f7c4d497d84c1/releases/6847eq4j6hd8g). Web: [number-train-paul.web.app](https://number-train-paul.web.app).

Each folder has its own README with build steps. In short:

1. `npm install` in the app folder
2. `./scripts/sync-www.sh` to copy the web app into `www/` (gitignored)
3. `npx cap sync android`
4. Place the existing release keystore in `keystore/` and a filled-in `keystore.properties` (see `keystore.properties.example`)
5. Set `sdk.dir` in `android/local.properties` or `ANDROID_HOME`, then `./gradlew assembleRelease` from `android/`

Never commit `keystore/`, `*.jks`, `keystore.properties`, `local.properties`, `www/`, `dist/`, or `config.local.js`. The same keystore must be used for every update of that app.
