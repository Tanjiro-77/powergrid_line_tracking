# GridTrace v1.1.0 — Android APK, Google Play & PhonePe Indus Appstore Guide

## 1. GitHub Actions APK Build (Zero Local Gradle Needed)
Workflow file: [`.github/workflows/build-android-apk.yml`](./.github/workflows/build-android-apk.yml)

It **strictly builds an installable `.apk`** (never `.aab`), runs `tsc --noEmit` + `npm test` first, configures R8 shrinking + safe ProGuard keep rules, and uploads the APK under **GitHub → Actions → Artifacts**.

### Optional: Set Up Your Own Release Keystore (Required for Store Uploads)
Without secrets, GitHub Actions still builds a working **debug-signed APK** for direct phone testing.  
For **Google Play Store** and **PhonePe Indus Appstore**, generate a release keystore once on your PC:

```powershell
keytool -genkeypair -v -storetype PKCS12 -keystore gridtrace-release.keystore -alias gridtrace -keyalg RSA -keysize 2048 -validity 10000
[Convert]::ToBase64String([IO.File]::ReadAllBytes("gridtrace-release.keystore")) | Set-Clipboard
```

> Keep `gridtrace-release.keystore` and passwords backed up safely — never commit `.keystore` files to Git.

Add these 4 repository secrets in **GitHub → Settings → Secrets and variables → Actions**:
1. `ANDROID_KEYSTORE_BASE64` — pasted Base64 string from above
2. `ANDROID_KEYSTORE_PASSWORD` — keystore password
3. `ANDROID_KEY_ALIAS` — `gridtrace`
4. `ANDROID_KEY_PASSWORD` — key password

### Trigger a Release APK
```powershell
git add .
git commit -m "chore: release GridTrace v1.1.0"
git tag v1.1.0
git push origin main --tags
```
Or run manually from **GitHub → Actions → Build Android APK (v1.1.0) → Run workflow** (choose `arm64-v8a` for the smallest APK, or `arm64-v8a,armeabi-v7a` if older 32-bit Android phones need support).

---

## 2. PhonePe Indus Appstore Checklist
Indus Appstore **accepts signed `.apk` uploads directly**.
- Package ID: `in.powergrid.gridtrace`
- Version: `1.1.0` (`versionCode: 2`)
- APK: Download the release-signed `.apk` from the GitHub Actions run.
- Privacy Policy URL: Host [`PRIVACY_POLICY.md`](./PRIVACY_POLICY.md) (e.g., via your public GitHub repo URL or GitHub Pages).
- Category: **Tools / Productivity** (Utilities)
- Graphics needed:
  - App Icon: `512×512 PNG` (export from `assets/icon.png`)
  - Feature Banner + 4–6 phone screenshots from your Android device (`Map`, `Lines`, `Patrol`, `Tools`, `Shift Handover`)
- Permissions note: Explain foreground Location is only for showing GPS relative to transmission towers and finding nearest towers during patrolling.

---

## 3. Google Play Console Checklist
- **Important policy note:** Google Play Console accepts **`.aab` (App Bundle)** for *new* app uploads (`eas.json` `production` profile builds `.aab` automatically via `eas build -p android --profile production`). The GitHub workflow above strictly builds `.apk` for direct install and Indus Appstore.
- **Same signing key:** Upload with the same `gridtrace-release.keystore` (enrol in Play App Signing).
- **Data Safety Form:**
  - Data collected by developer: **None** (100% local SQLite storage; no servers, no ads, no analytics).
  - Location permission: Foreground only, optional (app functions offline for browsing maps/records).
  - Third-party requests: Only free Esri map tiles & user-triggered Open-Meteo elevation lookup (single lat/lng).
- **Privacy Policy URL:** Link to your hosted `PRIVACY_POLICY.md`.
- **Target Audience & Content Rating:** Utility / Enterprise Field Tool, 18+ / General (no UGC, no ads, no payments).
- **Government/Trademark Review Tip:** In the Play Store title/description, avoid implying official endorsement by POWERGRID unless you have formal authorization (e.g., describe it as *"GridTrace — Offline EHV Line & Tower GIS Field Utility"*).
