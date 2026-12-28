# Chess Coach — Android

Capacitor 7 wrapper around the [Chess Coach](../../chess-coach/) web app.

- **Application ID:** `com.paulaxisa.chesscoach`
- **Version in this tree:** 1.0.0 (versionCode 1)
- **Permissions:** `VIBRATE` only (short buzz on moves). No network permission — the engine runs entirely on the phone.
- **Orientation:** portrait, either way up (`sensorPortrait`), fullscreen, screen kept on.
- **Needs:** JDK 21, Android SDK, Node.js, and the release keystore (alias `chesscoach`)

## Build a release APK

The normal path is the **CI and release** GitHub Actions workflow
(see [`../../RELEASING.md`](../../RELEASING.md)): choose app `chess-coach`.
Before the first run, add the signing secrets for this app
(`CHESS_COACH_KEYSTORE_BASE64`, `CHESS_COACH_STORE_PASSWORD`,
`CHESS_COACH_KEY_ALIAS`, `CHESS_COACH_KEY_PASSWORD`) from a new
`chesscoach-release.jks` keystore. `build-only` mode then produces the signed
APK as a workflow artifact. `release` mode additionally needs the app
registered in Firebase and its App ID filled into
`.github/scripts/apps.json` (`firebaseAppId`, currently empty) — until then
use `build-only`.

Locally:

```bash
cd android/chess-coach
npm install
./scripts/sync-www.sh
npx cap sync android
```

Copy `keystore.properties.example` to `keystore.properties` and point it at
the release keystore (`chesscoach-release.jks`), filling in the passwords.
Create `android/local.properties` with `sdk.dir=/path/to/android-sdk`, or set
`ANDROID_HOME`. Then:

```bash
cd android
./gradlew assembleRelease
```

The signed APK is written under `android/app/build/outputs/apk/release/`.
Always sign with the same keystore (kept privately, never in git).

`./scripts/sync-www.sh` copies `../../chess-coach/` into `www/`, skips
`sw.js`, `README.md` and the `test/` folder, and removes the service-worker
registration. `www/` is gitignored.

## Notes on this wrapper

- Launcher icon and splash are vector drawables
  (`res/drawable/ic_launcher.xml`, `splash.xml`) — no binary PNG assets.
- `android/gradlew`, `android/gradle/wrapper/gradle-wrapper.jar` and
  `scripts/sync-www.sh` are symlinks to the Number Train wrapper's copies.
  They were pushed through the GitHub API, which cannot upload binary files
  or set the executable bit; the symlinks keep CI working. Replace them with
  real copies from any other wrapper if you prefer.
