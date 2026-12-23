## Website-first Android delivery

Android is a lightweight Capacitor WebView with a small local bootstrap shell and a hosted website proxy. The installed app keeps the stable `https://localhost` origin, while its service worker fetches the actual HTML, CSS, JavaScript, images, and quiz content from the trusted hosted Redro Islamic website.

- Push website changes to `main`; GitHub Actions builds and publishes them to GitHub Pages. The installed APK receives them on its next reload or launch. Routine website edits do not create or require a new APK.
- The service worker proxies only requests made by the native Capacitor origin. Browser/PWA users load the hosted website directly.
- The hosted site sends CORS headers so the local service worker can fetch the remote files. Requests omit cookies and credentials, and the remote host is fixed in the service worker.
- The local origin is intentional: it preserves existing `localStorage` and `IndexedDB` data, including settings, prayer records, activity progress, and cached Quran surahs. Web updates replace cached web resources, not user records.
- The service worker uses network-first delivery and retains the last successful website assets as an offline fallback. A first installation or first launch still needs internet access to obtain the hosted website.
- The native Capacitor bridge remains available to the trusted hosted app for Android-only functions such as local prayer notifications, location permissions, and the Android system share sheet. The share action points to the app's detail page in Redro Store.
- Android authentication uses `@capgo/capacitor-neon` so Better Auth sessions are stored in app-private native storage rather than relying on WebView cookies. The Data API client retrieves the current native session JWT for each request; browser/PWA users continue using the web Neon Auth client. This requires an APK update because it adds a native Capacitor plugin.
- Prayer notifications are rescheduled when the app returns after a long background period, so changed dates and location data can be reflected in the next schedule. Protect the GitHub repository and GitHub Pages deployment permissions; never load untrusted scripts or third-party app code into this WebView.

A one-time baseline APK update is required to install this bootstrap proxy for existing installations. After that, ordinary website changes deploy through GitHub Pages without another APK. APK updates remain necessary only for Android-native changes such as Java/Kotlin, permissions, native plugins, notification/audio integration, or application identity. Do not configure `server.url`: changing the WebView origin would hide existing local user data and expose the native bridge on a different origin.

## Deployment

GitHub Actions runs `npm test` and `npm run build`, verifies the generated `www/` output, and publishes it to GitHub Pages from `main`. Pull requests run validation and build checks without changing the live site. The production website is served from `https://mhamedshasho.github.io/REDRO-ISLAMIC/`. The Android service worker fetches hosted assets from this fixed HTTPS origin while preserving the app's local `https://localhost` origin and its existing user data. No separate hosting provider or deployment secret is required.

## Competition points and XP progression

Competition Points and XP are separate balances. Family leaderboards use Competition Points only; personal levels use lifetime XP only. The level threshold from level L is `100 + 50L + 15L²` XP. XP earned by activity is stored per event and daily XP totals are stored in `daily_score_summaries`.

Current server scoring rules:
- Prayer check-in: 4 Competition Points and 8 XP per valid daily prayer check-in.
- Daily deed: 2 Competition Points and 4 XP per listed deed.
- Completed adhkar item: 1 Competition Point and 2 XP; completed adhkar category: 5 Competition Points and 10 XP.
- Completed Surah: 5 Competition Points and 15 XP; a completed Surah can be recorded again on a later day.
- Quran ayah repeats: every distinct valid repeat event earns 1 Competition Point and 2 XP; there is no diminishing-return schedule or daily repeat ceiling.
- Quiz: each validated client-reported score is bounded to the quiz's natural 0–10 range; XP is category-weighted (Quran 1.20×, Seerah 1.10×, Adhkar 1.00×, mixed 1.25×), with a perfect-score bonus.
- Daily streak bonus: 2 × current streak XP, once on the first activity of each active day.
- There are no daily, weekly, or lifetime ceilings on accumulated Competition Points or XP. The database still enforces family membership, fixed server-side awards, valid activity identifiers, idempotency, and same-day duplicate prevention for one-time daily check-ins.

The weekly dashboard tracks 100 XP, 15 prayer check-ins, 10 adhkar completions, and 3 quizzes. Achievement badges are derived from server-backed XP, streak, Surah, and quiz history; they do not grant religious claims or additional points. Quiz answer checking still runs in the current client quiz flow, so the server bounds and weights submitted results but this is not yet a fully cheat-proof quiz protocol.

## Neon database migrations

The dedicated Neon project uses the ordered SQL migrations in `database/migrations/`. Apply `001_family_competition.sql` once, then `002_neon_auth_family_security.sql` once. Migration `003_serialize_daily_score_awards.sql` adds the per-user/day concurrency lock for databases where migration 002 was already applied before that lock existed. Migration `004_mixed_quiz_scoring.sql` retains the lock and adds the mixed `quiz-all` category. Apply 004 after 002 (and after 003 if 003 was already applied). Migration `005_xp_progression_scoring.sql` adds separate personal XP, level progression data, uncapped streak bonuses, unlimited repeat rewards, prayer scoring, and server-side activity validation without daily, weekly, or lifetime score ceilings. It also removes the old lifetime-only Surah completion index while preserving same-day idempotency. Apply 005 after 004. It preserves all existing activity rows and initializes legacy XP from existing competition totals; it does not delete user or family data. The application falls back to the previous schema until 005 is applied, and prayer XP/points remain disabled until the new columns are detected. After applying 005, verify that `activity_events.xp_points`, `daily_score_summaries.xp_total`, `current_streak`, and `streak_bonus` exist, and that `public.record_activity(uuid,text,integer,uuid,date)` contains `pg_advisory_xact_lock`. Do not rerun migration 002 as a shortcut: it includes a one-time foreign-key constraint addition and is not intended as a repeatable migration. Never paste database owner credentials into the browser app or repository.

## Repository map
- `index.html`: app shell, navigation, section markup, external font/icon declarations.
- `styles.css`: design tokens, responsive layout, themes, Quran reading typography.
- `app.js`: application state, Quran/adhkar rendering, prayer and feature logic.
- `offline-data.js`, `sw.js`: offline data and service-worker behavior.
- `quiz/questions.json`: bundled, validated offline quiz bank.
- `scripts/smoke-check.mjs`: source, scoring, quiz-data, and packaging smoke checks.
- `android/`: Capacitor Android wrapper and native notification integration.
- `.github/workflows/android-apk.yml`: Android build and downloadable workflow artifact; it does not publish a public GitHub Release.

## Accessibility and responsive layout
The app keeps its compact mobile layout on phones. On wider screens, the content frame expands moderately and the quick-action grid gains a fourth column. Keyboard navigation receives a visible `:focus-visible` outline, disabled controls are visually distinct, and reduced-motion preferences suppress nonessential transitions and animations. Custom settings switches also expose their focus ring on the visible switch control, including high-contrast forced-colors mode. The additive stylesheet is packaged in Android builds and precached by the service worker.

## Quran rendering
The Quran text is fetched as Uthmani text from AlQuran Cloud and rendered as Unicode. Missing glyph boxes can be caused by unavailable font glyph coverage or WebView font fallback. The reader CSS therefore uses a multi-font Arabic fallback stack, explicit RTL isolation, generous line-height, and overflow-safe spacing. Test on a real Android WebView with short and long ayahs, including Quranic annotation marks and stop signs. Never alter the source Quran text as a visual workaround.

The current web font declarations depend on Google Fonts being reachable. The fallback stack improves resilience but is not a substitute for bundling and licensing a verified Quran font with full Uthmani glyph coverage. A future self-hosted font change must include its license and a glyph-coverage verification.

## Local build
```bash
npm install
npm test
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

## Local data and offline behavior
Personal activity progress, preferences, and prayer-time cache remain on-device. Family competition points and their activity ledger are stored server-side and require a signed-in account in a family; local pre-login activity is never imported into the competition. Daily activity, Quran ayah repeat, and quiz-attempt keys use one local-calendar date formatter so they do not depend on the device locale. Quran ayah repeat points are explicit self-reports and are not proof of recitation. Offline backup export includes only known Redro storage keys and cached Quran text; import validates the file, applies a key allowlist, and rejects oversized or malformed data. Cached Quran surahs are validated before individual writes or batch restores. Batch restores replace the previous cached-surah set in one IndexedDB transaction, so the restored backup does not silently retain unrelated older surahs and a failed transaction cannot leave a partial replacement. Audio is not included in the backup.

The current prayer-time cache is location- and local-date-specific. If no current cache exists, the app clearly reports that current timings are unavailable instead of displaying hard-coded or stale times. The cache refreshes when connectivity returns. Concurrent requests use a freshness token and location/date snapshot, so a delayed response for an older location or day cannot replace the current timings. The service worker precaches the Quran typography stylesheet and the local quiz bank. For browser/PWA users on the hosted website, same-origin requests use network-first caching so newly deployed website files reach them on the next request, while the last successful response remains available offline. This service worker does not replace the Android APK's bundled web assets. Each service-worker release advances the app cache version and removes obsolete Redro app caches while preserving separately managed audio/interface caches. Third-party resources are not copied into the app cache. Quran text downloads resume by skipping already stored Surahs and preserve accurate partial progress after interruptions. They validate the Arabic API response, expected Surah number, and ayah order before storing each Surah; translations are attached only when the optional translation payload has a matching ayah count and valid text entries; the Arabic request is authoritative and the English translation request is optional: HTTP errors, invalid JSON, network failure, malformed translation entries, or a translation ayah-count mismatch leave translations blank without blocking valid Arabic text. An Arabic HTTP or payload failure remains a visible load error.

## Release process
Pushing to `main` starts the Android workflow. The workflow builds an APK and uploads it as a GitHub Actions artifact. Signing secrets are not currently configured, so the artifact is a debug APK. It does not create or publish a GitHub Release. A public release must be prepared and approved separately after real-device testing. Keep the signing keystore and passwords only in GitHub Actions Secrets; never commit them. Android builds currently package local `www/` assets; do not configure a remote runtime URL.

## Change checklist
- Verify Arabic shaping and Quranic marks on Android, not only desktop Chrome.
- Verify dark and light themes, narrow phones, and wider screens.
- Verify the relevant offline/cache path when changing data rendering.
- Verify that stopping or switching Quran playback cannot be undone by a late offline-audio cache response.
- Verify Quran loading with the English translation endpoint unavailable: Arabic Uthmani ayahs must still render, while the translation control may show no translation. Verify an Arabic endpoint failure still produces a recoverable load error.
- Keep external API failures visible and recoverable.
- Before any future remote-content mode, complete a security review and verify native plugin calls, cold start, offline relaunch, service-worker refresh, redirects, and navigation boundaries on physical Android devices.
- Update this guide and README when build or release behavior changes.
