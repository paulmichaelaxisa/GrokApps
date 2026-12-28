# AUD ⇄ IDR Converter — Android (Capacitor)

Wraps `../../aud-idr-converter/` into a signed Android APK (`com.paulaxisa.audidrconverter`).

## Local build
```bash
./scripts/sync-www.sh
npm ci
npx cap sync android
cd android && ./gradlew assembleRelease
```
