# Zara's Tricks — Android (Capacitor)

Wraps `../../zara-tricks/` into a signed Android APK (`com.paulaxisa.zaratricks`).

## Local build
```bash
./scripts/sync-www.sh
npm ci
npx cap sync android
cd android && ./gradlew assembleRelease
```
