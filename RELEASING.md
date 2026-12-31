# Releasing a GrokApps app

Releases are built by GitHub Actions (workflow **CI and release**, file `.github/workflows/ci-release.yml`). You don't need the build machine, Android Studio, or the signing keys on your own device. You don't need to bump `versionCode` or the service-worker cache name either: CI does both.

Only release when you mean to. **release** mode uploads the signed APK to Firebase App Tester and deploys the app's web site. **build-only** just builds the signed APK and checks its signature. For the kids' apps the APK is also kept as a downloadable artifact for 7 days. Daily Learn, Smart Home and Chess Coach are Paul-only, and this repo is public, so their APKs are never uploaded as artifacts, in either mode.

## From your phone (GitHub app)

1. Open the **GrokApps** repository.
2. Tap **Actions** (in the repo menu; on some versions it's under **⋯**).
3. Tap **CI and release**, then **Run workflow**.
4. Choose the **app** and the **mode** (`build-only` or `release`).
5. Leave **notes** and **version** empty unless you want to override them. Notes default to the recent commits for that app. The version defaults to the version name in the repo.
6. Tap **Run workflow**.
7. When the run finishes, open it to see the summary (version, versionCode, notes). In build-only mode the APK is under **Artifacts** for the kids' apps (kept 7 days). Daily Learn, Smart Home and Chess Coach builds don't upload an artifact; the run log shows the signature check instead.

## From a laptop (github.com)

1. Go to https://github.com/paulmichaelaxisa/GrokApps/actions/workflows/ci-release.yml
2. Click **Run workflow**, choose the app and mode, optionally fill in notes or version, then click **Run workflow**.

Or from a terminal with `gh`:

```bash
gh workflow run ci-release.yml -R paulmichaelaxisa/GrokApps -f app=number-train -f mode=build-only
```

## With a tag

Push an annotated tag named `<app>-v<version>`. A tag push always releases.

```bash
git tag -a number-train-v1.2.0 -m "What changed"
git push origin number-train-v1.2.0
```

The tag message becomes the release notes. A lightweight tag (no message) falls back to the recent commits for that app.

## What CI sets automatically

- **versionName**: the tag version, or the optional version input, or the `versionName` already in `android/<app>/android/app/build.gradle`.
- **versionCode**: the `versionCode` in `build.gradle` plus the workflow run number, so each build is higher than the one before and higher than the version in the repo.
- **Service-worker cache**: the deployed web copy of `sw.js` gets the cache name stamped with the versionCode (for example `number-train-v2-b12`), so browsers drop the old cache.

## Apps

| App | Tag prefix | App Tester | Web |
| --- | --- | --- | --- |
| Number Train | `number-train-v` | family | number-train-paul.web.app |
| Shape Post Box | `shape-post-box-v` | family | shape-post-box-paul.web.app |
| Liam Words | `liam-words-v` | family | liam-words-paul.web.app |
| Beach Bubble Pop | `beach-bubble-pop-v` | family | beach-bubble-pop-paul.web.app |
| Beat Buddies | `beat-buddies-v` | family | beat-buddies-paul.web.app |
| Hop Hop | `hop-hop-v` | family | hop-hop-paul.web.app |
| Sleepy Kitten | `sleepy-kitten-v` | family | sleepy-kitten-paul.web.app |
| Daily Learn | `daily-learn-v` | paul.axisa@gmail.com only | no hosting site |
| Smart Home | `smart-home-v` | paul.axisa@gmail.com only | smart-home-paul.web.app (demo) |
| AUD ⇄ IDR Converter | `aud-idr-converter-v` | family | aud-idr-converter-paul.web.app |
| Zara's Tricks | `zara-tricks-v` | family | zara-tricks-paul.web.app |
| Chess Coach | `chess-coach-v` | paul.axisa@gmail.com only | no hosting site |

ASX Sim Viewer and Household Money are not in this repo and are not built by this workflow.

## Every push and pull request

The **Tests** job runs the existing tests for the apps that changed. It never builds a release or deploys.

## Secrets

Signing keys and the Firebase service account are stored as encrypted GitHub Actions secrets. Never commit keystores, `keystore.properties`, `config.local.js`, APKs, `www/`, `node_modules` or `local.properties`.
