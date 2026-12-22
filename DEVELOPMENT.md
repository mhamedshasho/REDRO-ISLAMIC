## Update architecture: local Capacitor shell + verified OTA web bundles

Android continues to load a local Capacitor asset origin. We do not set `server.url`, point a privileged WebView at a remote website, or expose the native bridge to remote pages.

The one-time baseline APK includes `@capgo/capacitor-updater` v8 (matched to Capacitor 8) and its local JavaScript bridge. The updater runs in manual mode and downloads versioned web bundles from public GitHub Releases. The Capgo CLI creates the required ZIP format and SHA-256 checksum; the app passes the checksum to the native updater before activation. This is integrity verification, not a claim that the release metadata is a separate cryptographic signature. Release publishing must remain restricted to trusted repository maintainers.

The app calls `notifyAppReady()` immediately on each native launch. A newly activated bundle that fails the updater's startup readiness check can roll back to the last successful local bundle. The update flow is Android-only, checks the fixed Redro repository release endpoint, accepts only the expected release tag and GitHub asset origin, and checks for updates automatically every 30 minutes while the app is in use, then activates a verified web bundle. No APK download is needed for web-only changes. Browser/PWA users continue to receive normal same-origin service-worker updates.

### Web-only updates
- HTML, CSS, layout, responsive behavior, accessibility, ordinary JavaScript features, quiz content, and explanatory copy.
- Quran and adhkar presentation/content updates, while never altering authoritative Quran source text.
- Web-side bug fixes and server-delivered content.
- Web-only changes publish a ZIP bundle to GitHub Releases; the installed APK downloads and activates it without reinstalling the APK.

### Native APK updates (required)
- Capacitor/Android plugin additions or changes, Java/Kotlin code, Android permissions/manifest changes, notification-channel behavior, native audio integration, application identity, signing configuration, or changes to the native bridge.
- The initial OTA-enabled baseline APK is required once. Existing APK installations cannot gain the updater plugin merely from a website deployment.

Do not silently overwrite or delete local IndexedDB/localStorage records during upgrades. Keep backup compatibility and migrations backward-compatible. OTA bundles replace app files only; user records remain in their separate browser storage.

### Deployment gate
The OTA integration is being prepared on the feature branch and is not active for existing installations until the one-time baseline APK update is reviewed, built, and installed. The web-update workflow is scoped to web assets and publishes versioned GitHub Releases. The Android workflow is scoped to native project/config/dependency changes. Do not configure `server.url` or `REDRO_SERVER_URL`.

## Repository map
- `index.html`: app shell, navigation, section markup, external font/icon declarations.
- `styles.css`: design tokens, responsive layout, themes, Quran reading typography.
- `app.js`: application state, Quran/adhkar rendering, prayer and feature logic.
- `offline-data.js`, `sw.js`: offline data and service-worker behavior.
- `quiz/questions.json`: bundled, validated offline quiz bank.
- `scripts/smoke-check.mjs`: source, scoring, quiz-data, and packaging smoke checks.
- `android/`: Capacitor Android wrapper and native notification integration.
- `.github/workflows/android-apk.yml`: Android build and GitHub Release publication.

## Accessibility and responsive layout
The app keeps its compact mobile layout on phones. On wider screens, the content frame expands moderately and the quick-action grid gains a fourth column. Keyboard navigation receives a visible `:focus-visible` outline, disabled controls are visually distinct, and reduced-motion preferences suppress nonessential transitions and animations. Custom settings switches also expose their focus ring on the visible switch control, including high-contrast forced-colors mode. The additive stylesheet is packaged in Android builds and precached by the service worker.

## Quran rendering
The Quran text is fetched as Uthmani text from AlQuran Cloud and rendered as Unicode. Missing glyph boxes can be caused by unavailable font glyph coverage or WebView font fallback. The reader CSS therefore uses a multi-font Arabic fallback stack, explicit RTL isolation, generous line-height, and overflow-safe spacing. Test on a real Android WebView with short and long ayahs, including Quranic annotation marks and stop signs. Never alter the source Quran text as a visual workaround.

The current web font declarations depend on Google Fonts being reachable. The fallback stack improves resilience but is not a substitute for bundling and licensing a verified Quran font with full Uthmani glyph coverage. A future self-hosted font change must include its license and a glyph-coverage verification.

## Local build
```bash
npm ci
npm test
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

## Local data and offline behavior
Activity points, Quran completion records, preferences, and prayer-time cache remain on-device. Daily activity, Quran ayah repeat, and quiz-attempt keys use one local-calendar date formatter so they do not depend on the device locale. Quran ayah repeat points are explicit self-reports and are not proof of recitation. Offline backup export includes only known Redro storage keys and cached Quran text; import validates the file, applies a key allowlist, and rejects oversized or malformed data. Cached Quran surahs are validated before individual writes or batch restores. Batch restores replace the previous cached-surah set in one IndexedDB transaction, so the restored backup does not silently retain unrelated older surahs and a failed transaction cannot leave a partial replacement. Audio is not included in the backup.

The current prayer-time cache is location- and local-date-specific. If no current cache exists, the app clearly reports that current timings are unavailable instead of displaying hard-coded or stale times. The cache refreshes when connectivity returns. Concurrent requests use a freshness token and location/date snapshot, so a delayed response for an older location or day cannot replace the current timings. The service worker precaches the Quran typography stylesheet and the local quiz bank. For browser/PWA users on the hosted website, same-origin requests use network-first caching so newly deployed website files reach them on the next request, while the last successful response remains available offline. This service worker does not replace the Android APK's bundled web assets. Each service-worker release advances the app cache version and removes obsolete Redro app caches while preserving separately managed audio/interface caches. Third-party resources are not copied into the app cache. Quran text downloads resume by skipping already stored Surahs and preserve accurate partial progress after interruptions. They validate the Arabic API response, expected Surah number, and ayah order before storing each Surah; translations are attached only when the optional translation payload has a matching ayah count and valid text entries; the Arabic request is authoritative and the English translation request is optional: HTTP errors, invalid JSON, network failure, malformed translation entries, or a translation ayah-count mismatch leave translations blank without blocking valid Arabic text. An Arabic HTTP or payload failure remains a visible load error.

## Release process
Pushing to `main` starts the Android workflow. With all Android signing secrets configured, the workflow publishes a signed APK to GitHub Releases. Without signing secrets, it publishes a prerelease debug APK. Keep the signing keystore and passwords only in GitHub Actions Secrets; never commit them. Android builds currently package local `www/` assets; do not configure a remote runtime URL.

## Change checklist
- Verify Arabic shaping and Quranic marks on Android, not only desktop Chrome.
- Verify dark and light themes, narrow phones, and wider screens.
- Verify the relevant offline/cache path when changing data rendering.
- Verify that stopping or switching Quran playback cannot be undone by a late offline-audio cache response.
- Verify Quran loading with the English translation endpoint unavailable: Arabic Uthmani ayahs must still render, while the translation control may show no translation. Verify an Arabic endpoint failure still produces a recoverable load error.
- Keep external API failures visible and recoverable.
- Before any future remote-content mode, complete a security review and verify native plugin calls, cold start, offline relaunch, service-worker refresh, redirects, and navigation boundaries on physical Android devices.
- Update this guide and README when build or release behavior changes.
