# Hop Hop — Android

Capacitor 7 wrapper around the [Hop Hop](../../hop-hop/) web app.

- **Application ID:** `com.paulaxisa.hophop`
- **Version in this tree:** 1.0.0 (versionCode 1)
- **Permissions:** `VIBRATE` only (haptics on a jump / star / celebration). No network permission.
- **Orientation:** follows the device (`fullUser`), fullscreen, screen kept on.
- **Needs:** JDK 21, Android SDK, Node.js, and the release keystore (alias `hophop`)

## Build a release APK

```bash
cd android/hop-hop
npm install
./scripts/sync-www.sh
npx cap sync android
```

Copy `keystore.properties.example` to `keystore.properties` and point it at the release keystore (`hophop-release.jks`), filling in the passwords. Create `android/local.properties` with `sdk.dir=/path/to/android-sdk`, or set `ANDROID_HOME`. Then:

```bash
cd android
./gradlew assembleRelease
```

The signed APK is written under `android/app/build/outputs/apk/release/`. Bump `versionCode` and `versionName` in `android/app/build.gradle` for every new App Tester build. Always sign with the same keystore (kept privately, never in git).

`./scripts/sync-www.sh` copies `../../hop-hop/` into `www/`, skips `sw.js`, `README.md`, `DESIGN-NOTES.md` and the `test/` folder, and removes the service-worker registration. `www/` is gitignored.
