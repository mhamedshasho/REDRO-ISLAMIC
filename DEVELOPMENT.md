# Redro Islamic — Developer Guide

## Product principles
- Arabic-first, RTL, mobile-first; preserve the Redro charcoal/black and red identity.
- Keep prayer times, Quran text, translations, adhkar, and religious references attributable to their data sources.
- Do not silently rewrite Quran text, normalize Quranic marks, or strip Unicode characters to hide rendering defects.
- Preserve local-first storage for preferences and personal progress. Do not introduce accounts or cloud storage without an explicit product decision.
- Respect reduced-motion preferences and maintain keyboard-visible focus states.
- Treat the Android APK as a thin native shell wherever possible; deliver ordinary UI, content, and web-feature updates from the hosted web app.

## Update architecture: thin Android shell + hosted web app

The Android wrapper is built with Capacitor. When the GitHub Actions repository variable `REDRO_SERVER_URL` is set to the canonical HTTPS deployment URL, Capacitor points the Android WebView at that hosted web app. If the variable is absent, builds continue to package and use the local `www/` web assets. The config rejects non-HTTPS remote URLs.

### Web-only updates (no APK required)
- HTML, CSS, layout, responsive behavior, accessibility, and ordinary JavaScript features.
- Quran presentation code (never alter the authoritative Quran source text), adhkar presentation, quiz content, explanatory copy, and other server-delivered content.
- Web-side bug fixes and service-worker-managed asset updates.

Deploy these changes to the same stable HTTPS origin. The installed app loads the updated site on its next visit/reload; the service worker manages web asset caching. Keep cache versioning deliberate and retain a usable offline experience after the first successful load.

### Native APK updates (required)
- Capacitor/Android plugin additions or changes, Java/Kotlin code, Android permissions/manifest changes, notification-channel behavior, native audio integration, application identity, signing configuration, or changes to the native bridge.
- Changes to the shell that cannot be delivered safely through the hosted web runtime.

Do not force users to reinstall for routine web releases. Never silently overwrite or delete their local IndexedDB/localStorage records during web deployment. Keep backup compatibility and migrations backward-compatible.

### Important deployment gate
The repository does not yet define a production website hostname or deployment workflow. Do not set `REDRO_SERVER_URL` until the canonical HTTPS site is deployed and verified. Add it under **Settings → Secrets and variables → Actions → Variables** (not as a secret). Then subsequent Android builds use the hosted site. A build without this variable remains a bundled-web fallback build.

Remote mode requires the hosted app to keep Capacitor's native bridge compatible and to be served from the trusted canonical origin. Do not load arbitrary third-party pages inside the privileged app WebView. Validate native plugin access, offline startup, service-worker updates, and navigation restrictions on a real Android device before publishing a remote-mode APK.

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

For a hosted-web Android build, set `REDRO_SERVER_URL=https://your-verified-domain.example` in the build environment before running `npx cap sync android`. Do not use the example hostname literally.

## Local data and offline behavior
Activity points, Quran completion records, preferences, and prayer-time cache remain on-device. Daily activity, Quran ayah repeat, and quiz-attempt keys use one local-calendar date formatter so they do not depend on the device locale. Quran ayah repeat points are explicit self-reports and are not proof of recitation. Offline backup export includes only known Redro storage keys and cached Quran text; import validates the file, applies a key allowlist, and rejects oversized or malformed data. Cached Quran surahs are validated before individual writes or batch restores. Batch restores replace the previous cached-surah set in one IndexedDB transaction, so the restored backup does not silently retain unrelated older surahs and a failed transaction cannot leave a partial replacement. Audio is not included in the backup.

The current prayer-time cache is location- and local-date-specific. If no current cache exists, the app clearly reports that current timings are unavailable instead of displaying hard-coded or stale times. The cache refreshes when connectivity returns. Concurrent requests use a freshness token and location/date snapshot, so a delayed response for an older location or day cannot replace the current timings. The service worker precaches the Quran typography stylesheet and the local quiz bank. Same-origin app requests use network-first caching so newly deployed website files reach installed users on their next request, while the last successful response remains available offline. Each service-worker release advances the app cache version and removes obsolete Redro app caches while preserving separately managed audio/interface caches. Third-party resources are not copied into the app cache. Quran text downloads resume by skipping already stored Surahs and preserve accurate partial progress after interruptions. They validate the Arabic API response, expected Surah number, and ayah order before storing each Surah; translations are attached only when the optional translation payload has a matching ayah count and valid text entries; the Arabic request is authoritative and the English translation request is optional: HTTP errors, invalid JSON, network failure, malformed translation entries, or a translation ayah-count mismatch leave translations blank without blocking valid Arabic text. An Arabic HTTP or payload failure remains a visible load error.

## Release process
Pushing to `main` starts the Android workflow. With all Android signing secrets configured, the workflow publishes a signed APK to GitHub Releases. Without signing secrets, it publishes a prerelease debug APK. Keep the signing keystore and passwords only in GitHub Actions Secrets; never commit them. Configure the repository variable `REDRO_SERVER_URL` only after the production HTTPS web app has been deployed and verified.

## Change checklist
- Verify Arabic shaping and Quranic marks on Android, not only desktop Chrome.
- Verify dark and light themes, narrow phones, and wider screens.
- Verify the relevant offline/cache path when changing data rendering.
- Verify that stopping or switching Quran playback cannot be undone by a late offline-audio cache response.
- Verify Quran loading with the English translation endpoint unavailable: Arabic Uthmani ayahs must still render, while the translation control may show no translation. Verify an Arabic endpoint failure still produces a recoverable load error.
- Keep external API failures visible and recoverable.
- For hosted mode, verify native plugin calls, cold start, offline relaunch, service-worker refresh, and safe navigation before publishing.
- Update this guide and README when build or release behavior changes.
