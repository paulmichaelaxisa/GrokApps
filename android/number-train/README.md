# Number Train — Android

Capacitor 7 wrapper around the [Number Train](../../number-train/) web app.

- **Application ID:** `com.paulaxisa.numbertrain`
- **Version in this tree:** 1.0.0 (versionCode 1)
- **Permissions:** `VIBRATE` only (gentle haptic tick on boarding and a soft pulse on celebration; parent toggle). No network permission.
- **Orientation:** landscape, either way up (`sensorLandscape`), fullscreen, screen kept on.
- **Needs:** JDK 21, Android SDK, Node.js, and the release keystore (alias `numbertrain`)

## Build a release APK

```bash
cd android/number-train
npm install
./scripts/sync-www.sh
npx cap sync android
```

Copy `keystore.properties.example` to `keystore.properties` and point it at the release keystore (`numbertrain-release.jks`), filling in the passwords. Create `android/local.properties` with `sdk.dir=/path/to/android-sdk`, or set `ANDROID_HOME`. Then:

```bash
cd android
./gradlew assembleRelease
```

The signed APK is written under `android/app/build/outputs/apk/release/`. Bump `versionCode` and `versionName` in `android/app/build.gradle` for every new App Tester build. Always sign with the same keystore (kept privately, never in git).

`./scripts/sync-www.sh` copies `../../number-train/` into `www/`, skips `sw.js`, `README.md`, `DESIGN-NOTES.md` and the `test/` and `tools/` folders, and removes the service-worker registration. `www/` is gitignored.
