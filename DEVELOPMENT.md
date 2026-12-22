# Redro Islamic — Developer Guide

## Product principles
- Arabic-first, RTL, mobile-first; preserve the Redro charcoal/black and red identity.
- Keep prayer times, Quran text, translations, adhkar, and religious references attributable to their data sources.
- Do not silently rewrite Quran text, normalize Quranic marks, or strip Unicode characters to hide rendering defects.
- Preserve local-first storage for preferences and personal progress. Do not introduce accounts or cloud storage without an explicit product decision.
- Respect reduced-motion preferences and maintain keyboard-visible focus states.
- Keep Android WebView content bundled and trusted until a reviewed remote-content architecture is implemented; preserve local-first user data.

## Update architecture: bundled Android shell + future hosted web delivery

The current production-safe Android build packages the web app from `www/` inside the Capacitor APK. This keeps the native bridge and app content on the trusted local origin. **A normal website deployment or service-worker update does not currently replace the web files bundled inside an already-installed Android APK.** Therefore, do not promise web-only updates to Android users yet.

Capacitor's `server.url` setting is intended for development/live-reload workflows, not as a production remote-content switch. Do not add a production hostname to that setting or enable a `REDRO_SERVER_URL` build variable. HTTPS alone is not sufficient protection: a remote page loaded in a privileged WebView can interact with native capabilities if origin/navigation boundaries are not designed and verified correctly.

### Intended web-only updates (future milestone)
- HTML, CSS, layout, responsive behavior, accessibility, ordinary JavaScript features, quiz content, and explanatory copy.
- Quran and adhkar presentation/content updates, while never altering authoritative Quran source text.
- Web-side bug fixes and server-delivered content.

Before enabling this, implement and review a production remote-content architecture that pins the canonical HTTPS origin, blocks untrusted navigation and redirects, defines a narrow native bridge/API boundary, preserves local data, and supports offline startup and rollback. Validate plugin behavior and security on physical Android devices. The service worker's network-first behavior applies to the hosted web/PWA origin; it does not by itself update the APK's bundled `www/` assets.

### Native APK updates (required)
- Capacitor/Android plugin additions or changes, Java/Kotlin code, Android permissions/manifest changes, notification-channel behavior, native audio integration, application identity, signing configuration, or changes to the native bridge.
- Until a reviewed remote-content architecture exists, changes to the web app bundled in `www/` also require a new APK for Android users.

Do not silently overwrite or delete local IndexedDB/localStorage records during upgrades. Keep backup compatibility and migrations backward-compatible.

### Deployment gate
No production website hostname or reviewed remote-content deployment workflow is configured. Keep Android builds on bundled `www/` assets. Do not create or set `REDRO_SERVER_URL`. A hosted website can still be deployed independently for browser/PWA users, but that alone does not update the installed Android package.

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
