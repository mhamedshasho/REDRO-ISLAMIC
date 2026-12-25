import fs from 'node:fs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const app = fs.readFileSync('app.js', 'utf8');
const accountModule = fs.readFileSync('account.js', 'utf8');
const familyMigration = fs.readFileSync('database/migrations/002_neon_auth_family_security.sql', 'utf8');
const scoreMigration = fs.readFileSync('database/migrations/003_serialize_daily_score_awards.sql', 'utf8');
const mixedScoreMigration = fs.readFileSync('database/migrations/004_mixed_quiz_scoring.sql', 'utf8');
const xpMigration = fs.readFileSync('database/migrations/005_xp_progression_scoring.sql', 'utf8');
const activityScoringMigration = fs.readFileSync('database/migrations/006_activity_scoring_and_restore.sql', 'utf8');
const quranReadingPointsMigration = fs.readFileSync('database/migrations/007_disable_quran_reading_points.sql', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const css = fs.readFileSync('styles.css', 'utf8');
const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const serviceWorker = fs.readFileSync('sw.js', 'utf8');
const capacitorConfig = fs.readFileSync('capacitor.config.ts', 'utf8');
const nativeNeonBridge = fs.readFileSync('native-neon-bridge.js', 'utf8');
const developmentGuide = fs.readFileSync('DEVELOPMENT.md', 'utf8');
const pagesWorkflow = fs.readFileSync('.github/workflows/web-updates.yml', 'utf8');
const accessibilityCss = fs.readFileSync('accessibility-responsive.css', 'utf8');
const offlineData = fs.readFileSync('offline-data.js', 'utf8');
const questionsPayload = JSON.parse(fs.readFileSync('quiz/questions.json', 'utf8'));
const questions = questionsPayload.questions;

const syntax = spawnSync(process.execPath, ['--check', 'app.js'], { encoding: 'utf8' });
assert.equal(syntax.status, 0, syntax.stderr || 'app.js syntax check failed');

assert.ok(html.includes('id="shareAppBtn"'), 'About panel must expose the official store share action');
assert.ok(fs.readFileSync('android/app/src/main/java/com/redro/islamic/RedroSharePlugin.java', 'utf8').includes('Intent.createChooser'), 'Android sharing must use the native system share sheet');
assert.ok(fs.readFileSync('android/app/src/main/java/com/redro/islamic/MainActivity.java', 'utf8').includes('registerPlugin(RedroSharePlugin.class)'), 'Native share plugin must be registered with Capacitor');
assert.ok(capacitorConfig.includes("webDir: 'www'"), 'Android must keep a local bootstrap shell');
assert.ok(capacitorConfig.includes("androidScheme: 'https'"), 'Capacitor Android must keep the stable HTTPS local origin');
assert.ok(!app.includes('checkForRedroWebUpdate') && !app.includes('updater.download('), 'The app must not use a separate OTA bundle updater');
assert.ok(!html.includes('capgo-updater.js'), 'The hosted app must not load a duplicate OTA updater bridge');
assert.ok(html.includes("navigator.serviceWorker.addEventListener('controllerchange'"), 'The bootstrap shell must reload once the remote-site proxy controls the WebView');
assert.ok(app.includes("document.addEventListener('click', event =>"), 'Primary navigation must use resilient delegated click handling');
assert.ok(app.includes("$('.section').forEach(section => section.classList.remove('active'))") && app.includes("$('.nav-item').forEach(item =>"), 'Section navigation must iterate over all sections and navigation items');
assert.ok(app.includes("document.body.classList.toggle('section-open', id !== 'home')"), 'Primary navigation must hide when a section is opened and return on home');
assert.ok(fs.readFileSync('styles.css', 'utf8').includes('body.section-open .bottom-nav'), 'Primary navigation hidden state must be styled');
assert.ok(!capacitorConfig.includes('server.url') && !capacitorConfig.includes('REDRO_SERVER_URL'), 'The WebView must retain its local origin to preserve existing local data');
assert.ok(serviceWorker.includes("const REMOTE_SITE_BASE = 'https://mhamedshasho.github.io/REDRO-ISLAMIC/';"), 'The Android WebView must use the GitHub Pages website');
assert.ok(serviceWorker.includes("localUrl.pathname.startsWith('/') ? localUrl.pathname.slice(1) : localUrl.pathname"), 'The hosted asset proxy must preserve the GitHub Pages project subpath');
assert.ok(pagesWorkflow.includes('actions/upload-pages-artifact@v3') && pagesWorkflow.includes('actions/deploy-pages@v4'), 'GitHub Actions must publish the built web application to GitHub Pages');
assert.ok(pagesWorkflow.includes('pages: write') && pagesWorkflow.includes('id-token: write'), 'GitHub Pages deployment must use the required scoped permissions');
assert.ok(!serviceWorker.includes('vercel.app') && !developmentGuide.toLowerCase().includes('vercel'), 'The app and developer guide must not depend on Vercel');
assert.ok(serviceWorker.includes('async function fetchRemoteSiteAsset(request)'), 'The service worker must proxy web assets from the hosted site');
assert.ok(serviceWorker.includes("self.location.origin === 'https://localhost'"), 'Only the native Capacitor origin may use the hosted-site proxy');
assert.ok(serviceWorker.includes("credentials: 'omit'") && serviceWorker.includes("cache: 'no-store'"), 'Remote site requests must omit credentials and revalidate content');
assert.ok(developmentGuide.includes('hosted website proxy'), 'Documentation must explain the hosted website proxy architecture');
assert.ok(developmentGuide.includes('localStorage') && developmentGuide.includes('IndexedDB'), 'Documentation must explain preservation of local user data');

assert.ok(Array.isArray(questions), 'Quiz bank must be an array');
assert.equal(questions.length, 24, 'Expected 24 curated quiz questions');
assert.equal(new Set(questions.map(question => question.id)).size, questions.length, 'Question IDs must be unique');

const counts = { quran: 0, seerah: 0, azkar: 0 };
for (const question of questions) {
  assert.ok(Object.hasOwn(counts, question.category), 'Question category must be supported');
  counts[question.category]++;
  assert.equal(question.options.length, 4, 'Each question must have exactly four options');
  assert.ok(Number.isInteger(question.answer) && question.answer >= 0 && question.answer < 4, 'Answer index must be valid');
  assert.ok(question.question.trim() && question.explanation.trim() && question.source.trim(), 'Question, explanation and source are required');
}
assert.deepEqual(counts, { quran: 9, seerah: 8, azkar: 7 });

assert.ok(app.includes('function normalizePersistedState()'), 'Persisted state must be normalized before rendering views');
assert.ok(app.includes('initializeView(\'Mushaf page reader\', initMushafReader)'), 'Quran initialization must be isolated from unrelated renderer failures');
assert.ok(app.includes('initializeView(\'adhkar categories\', renderAzkarCategories)'), 'Adhkar initialization must be isolated from unrelated renderer failures');
assert.ok(app.includes('initializeView(\'sebha\', updateSebhaUI)'), 'Sebha initialization must be isolated from unrelated renderer failures');
assert.ok(app.includes('Redro initialization failed:'), 'Initialization errors must be logged with the failing view name');
const initStart = app.indexOf('function init() {');
const initEnd = app.indexOf('// ==================== Ramadan', initStart);
assert.ok(initStart >= 0 && initEnd > initStart, 'Main initialization function must remain discoverable');
const initSource = app.slice(initStart, initEnd);
const htmlIds = new Set([...html.matchAll(/\\bid=["']([^"']+)["']/g)].map(match => match[1]));
const requiredInitIds = [...initSource.matchAll(/\\$\\(['"]#([^'"]+)['"]\\)/g)].map(match => match[1]);
for (const id of requiredInitIds) {
  assert.ok(htmlIds.has(id), 'Initialization references a missing HTML element: #' + id);
}

assert.ok(app.includes('function refreshPrayerNotificationsOnReturn()') && app.includes("document.addEventListener('visibilitychange', refreshPrayerNotificationsOnReturn)"), 'Prayer notifications must refresh after the app returns from a long background period');
assert.ok(app.includes('function renderMushafPage(pageNumber)') && app.includes('function initMushafReader()'), 'Mushaf page reader must initialize independently');
assert.ok(!app.includes("toLocaleDateString('en-CA')"), 'Activity and quiz date keys must not depend on locale formatting');
assert.ok(accountModule.includes('p_activity_date: localDateKey()'), 'Server activity records must use the device local date');
assert.ok(app.includes('window.RedroAccount.recordActivity') || app.includes('recordMyActivity(key,'), 'Account activity must be submitted through the authenticated server ledger');

assert.ok(familyMigration.includes('activity_events_daily_once_key') && familyMigration.includes('ON CONFLICT DO NOTHING'), 'Server ledger must prevent duplicate daily awards');
assert.ok(familyMigration.includes('pg_advisory_xact_lock') && familyMigration.indexOf('pg_advisory_xact_lock') < familyMigration.indexOf('IF EXISTS (\n    SELECT 1 FROM public.activity_events ae\n    WHERE ae.user_id = v_user_id AND ae.idempotency_key = p_idempotency_key'), 'Daily score cap must serialize concurrent awards before checking idempotency and totals');
assert.ok(scoreMigration.includes('CREATE OR REPLACE FUNCTION public.record_activity') && scoreMigration.includes('pg_advisory_xact_lock'), 'Forward migration 003 must deploy serialized score awards to existing Neon databases');
assert.ok(scoreMigration.indexOf('pg_advisory_xact_lock') < scoreMigration.indexOf('IF EXISTS (\n    SELECT 1 FROM public.activity_events ae\n    WHERE ae.user_id = v_user_id AND ae.idempotency_key = p_idempotency_key'), 'Forward migration must lock before checking idempotency and daily totals');

assert.ok(app.includes('function validateOfflineBackup('), 'Backup validator is required');
assert.ok(app.includes('REDRO_BACKUP_KEYS'), 'Backup import must use an allowlist');




assert.ok(app.includes('redro_prayer_times_cache_v1'), 'Prayer-time cache must be persisted');
assert.ok(app.includes("localStorage.setItem('redro_prayer_log', JSON.stringify(state.prayerLog))"), 'Daily prayer completion history must persist locally');
assert.ok(app.includes('function toggleDailyPrayer(prayerKey)'), 'Each of the five prayers must have a daily completion action');
assert.ok(app.includes('const dateKey = localDateKey();') && app.includes('state.prayerLog[dateKey] = entry'), 'Prayer completion must be stored under the local calendar date');
assert.ok(app.includes('Object.keys(state.prayerLog).sort((a, b) => b.localeCompare(a))'), 'Prayer history must preserve and display previous dates');
assert.ok(app.includes("'redro_prayer_log'"), 'Prayer history must be included in the offline backup allowlist');
assert.ok(html.includes('id="dailyPrayerList"') && html.includes('id="dailyPrayerHistory"'), 'Daily prayer tracker controls and history must be present in the UI');
assert.ok(fs.readFileSync('styles.css', 'utf8').includes('.daily-prayer-row.is-done'), 'Completed prayer rows must have a distinct visual state');


assert.ok(app.includes('file.size > 25 * 1024 * 1024'), 'Backup import must reject oversized files');
assert.ok(app.includes('seenSurahNumbers'), 'Backup import must reject duplicate Surahs');
assert.ok(app.includes('previousStorage'), 'Backup restore must preserve local storage if a write fails');
assert.ok(offlineData.includes('function validateSurahBatch(records)'), 'Offline Quran batch writes must validate records before opening a transaction');
assert.ok(offlineData.includes('try { validateSurahBatch([record]); }'), 'Single offline Surah writes must validate records before opening a transaction');
assert.ok(offlineData.includes('seen[record.number]'), 'Offline Quran batch writes must reject duplicate Surah numbers');
assert.ok(offlineData.includes('ayah.numberInSurah !== index + 1'), 'Offline Quran batch writes must reject malformed ayah order');
assert.ok(offlineData.includes('function replaceSurahs(records)'), 'Offline Quran backups must support atomic batch writes');
assert.ok(offlineData.includes('store.clear()') && offlineData.includes('store.put(record)'), 'Atomic Quran batch writes must use one IndexedDB transaction');
assert.ok(app.includes('RedroOffline.replaceSurahs(backup.surahs)'), 'Backup import must use atomic Quran batch writes when available');
assert.ok(app.includes('quran-arabic-response-invalid'), 'Offline Quran downloads must reject malformed Arabic API payloads');
assert.ok(app.includes('enData.data.ayahs.length === arabicAyahs.length'), 'Mismatched translation counts must be ignored while preserving valid Arabic ayahs');
assert.ok(app.includes('const translationRequest = fetch(') && app.includes('.catch(() => null)'), 'Translation network failures must not reject the Arabic Quran download request');
assert.ok(app.includes('quran-surah-number-mismatch'), 'Offline Quran downloads must reject a response for the wrong Surah');
assert.ok(app.includes('const savedSurahs = await RedroOffline.getAllSurahs();'), 'Offline Quran downloads must inspect already saved Surahs before requesting data');
assert.ok(app.includes('if (savedNumbers.has(num)) continue;'), 'Offline Quran downloads must skip Surahs already stored locally');
assert.ok(app.includes('توقف التنزيل بعد حفظ ${completed} من ${SURAH_NAMES.length} سورة'), 'Interrupted Quran downloads must report retained progress for resuming');
assert.ok(app.includes('cached.date === dateKey'), 'Prayer cache must be limited to the current local date');
assert.ok(app.includes('let prayerTimesRequestToken = 0;'), 'Prayer requests must have a monotonic freshness token');
assert.ok(app.includes('requestToken !== prayerTimesRequestToken') && app.includes('state.location.lat !== lat') && app.includes('localDateKey() !== dateKey'), 'Stale prayer responses must not overwrite newer location or date state');
assert.ok(!app.includes("Fajr: '05:37'"), 'Do not show hard-coded prayer times as current timings');
assert.ok(app.includes('quizQuestionTitle') && app.includes('quizResultTitle'), 'Quiz must move keyboard focus to question and result headings');
assert.ok(app.includes('aria-live="polite"'), 'Quiz feedback must be announced to assistive technology');
assert.ok(app.includes('state.prayerTimes = null;'), 'Missing offline prayer cache must not leave stale timings active');
assert.ok(app.includes('Math.abs(Number(cached.lat) - lat) < 0.001'), 'Prayer cache must match the saved location');
assert.ok(app.includes("window.addEventListener('online', () => fetchPrayerTimes())"), 'Prayer times must refresh when connectivity returns');

assert.ok(packageJson.scripts.build.includes('quran-typography.css'), 'Build must package Quran typography CSS');
assert.ok(packageJson.scripts.build.includes('accessibility-responsive.css'), 'Build must package accessibility and responsive CSS');
assert.ok(accessibilityCss.includes(':focus-visible'), 'Keyboard users must receive a visible focus indicator');
assert.ok(accessibilityCss.includes('.toggle-input:focus-visible + .toggle-ui'), 'Keyboard focus must remain visible on custom settings toggles');
assert.ok(accessibilityCss.includes('forced-colors: active'), 'Focus indicators must support high-contrast forced-colors mode');
assert.ok(accessibilityCss.includes('prefers-reduced-motion: reduce'), 'The interface must respect reduced-motion preferences');
assert.ok(accessibilityCss.includes('grid-template-columns: repeat(4'), 'Wider screens must use the expanded quick-action grid');
assert.ok(packageJson.scripts.build.includes('quiz/questions.json'), 'Build must package the offline quiz bank');
assert.ok(packageJson.scripts.build.includes('cp -R assets www/assets'), 'Website build must publish the complete app asset directory');
assert.ok(serviceWorker.includes("'./assets/logo-square-192.png'"), 'Service worker must precache the app icon assets');
assert.ok(serviceWorker.includes("'./account.js'"), 'Service worker must precache the account module');
assert.ok(serviceWorker.includes("'./quran-typography.css'"), 'Service worker must precache Quran typography');
assert.ok(serviceWorker.includes("'./accessibility-responsive.css'"), 'Service worker must precache accessibility and responsive styles');
assert.ok(serviceWorker.includes("'./quiz/questions.json'"), 'Service worker must precache quiz questions');
assert.ok(serviceWorker.includes("const CACHE_NAME = 'redro-islamic-v35'"), 'The service worker cache version must advance after restoring the original Mushaf reader');
assert.ok(serviceWorker.includes('// Browser/PWA users use their own hosted origin with a network-first cache.'), 'Browser/PWA assets must use their own hosted origin');
assert.ok(serviceWorker.includes("if (url.origin !== self.location.origin) return;"), 'The app must not cache arbitrary third-party responses');
assert.ok(serviceWorker.includes("if (request.mode === 'navigate')"), 'Offline navigation must fall back to the cached app shell');
assert.ok(serviceWorker.includes("key !== CACHE_NAME"), 'Activation must remove obsolete Redro app caches');





assert.ok(app.includes("enData.data.ayahs.length === arabicAyahs.length"), 'Mismatched translation ayah counts must be ignored rather than blocking Arabic');
assert.ok(app.includes("translation: typeof translation === 'string' ? translation : ''"), 'Invalid individual translation entries must not block Arabic ayahs');

console.log('Redro Islamic smoke checks passed.');
console.log('Quiz bank:', questions.length, 'questions; category distribution:', counts);

// Account-only scoring regression: local activity must never be treated as competition points.
assert.match(app, /Competition history is account-only/);
assert.match(app, /No local\/offline point accumulation/);

assert.ok(app.includes('Never import pre-login local activity'), 'Legacy local activity must never be imported into account points');
assert.ok(app.includes('window.RedroAccount.activityLog'), 'Competition history must use the authenticated server ledger cache');
assert.ok(accountModule.includes("await import('./native-neon-bridge.js')"), 'Capacitor builds must load the native Neon authentication bridge');
assert.ok(nativeNeonBridge.includes('CapacitorNeon.initialize') && nativeNeonBridge.includes('CapacitorNeon.getSession'), 'Native Neon bridge must initialize and restore secure sessions');
assert.ok(nativeNeonBridge.includes('getToken: async () => (await CapacitorNeon.getSession()).session?.accessToken ?? null'), 'Native Data API queries must use the current native session JWT');
assert.ok(packageJson.dependencies['@capgo/capacitor-neon']?.startsWith('^8.'), 'Native Neon plugin major must match Capacitor 8');
assert.ok(packageJson.dependencies['@neondatabase/neon-js'], 'Native bridge must bundle the Neon Data API client');
assert.ok(packageJson.scripts.build.includes('esbuild native-neon-bridge.js'), 'Android build must bundle the native-only Neon bridge');
assert.ok(serviceWorker.includes("url.pathname === '/native-neon-bridge.js'") && serviceWorker.includes('event.respondWith(fetch(request))'), 'Native bridge must be loaded from the APK rather than proxied from GitHub Pages');
assert.ok(html.includes('type="module" src="account.js"'), 'Neon account client must load in the web app');
assert.ok(packageJson.scripts.build.includes('account.js'), 'Account client must be included in the web build');

assert.ok(accountModule.includes('async function loadLeaderboard()'), 'Family leaderboard must load from the authenticated database');
assert.ok(accountModule.includes('row.rank = row.points === previousPoints ? previousRank : index + 1'), 'Equal leaderboard scores must share a competition rank');
assert.ok(accountModule.includes('function throwIfAuthError(result)') && accountModule.includes('if (result?.error)'), 'Neon Auth result errors must not be reported as successful sign-in or sign-out');
assert.ok(accountModule.includes('أدخل رمز التحقق الذي أرسلناه') && accountModule.includes('showEmailVerification(email, password)'), 'Sign-up must route users into the required email OTP verification flow');
assert.ok(accountModule.includes('if (!accountState.isAuthenticated) throw new Error'), 'Sign-in must verify that an authenticated session was actually established');
assert.ok(accountModule.includes('result = throwIfAuthError(await auth.getSession())'), 'Session refresh must surface returned Neon Auth errors');
assert.ok(accountModule.includes('for (let attempt = 0; attempt < 3; attempt += 1)'), 'Session restoration must retry transient launch-time network failures');
assert.ok(accountModule.includes('لم يتم تسجيل خروجك؛ ستتم إعادة المحاولة تلقائياً'), 'A network outage must not be mistaken for a signed-out account');
assert.ok(accountModule.includes('Redro activity submission failed:') && accountModule.includes('تعذر تأكيد تسجيل النشاط'), 'Network failures during score submission must be caught without claiming points were saved');
assert.ok(accountModule.includes('Redro activity was saved, but its history could not be refreshed:') && accountModule.includes('تم تسجيل النقاط على الخادم، لكن تعذر تحديث السجل حالياً'), 'A history refresh failure must not misreport a successfully recorded score as lost');
assert.ok(accountModule.includes('accountState.pendingActivities') && accountModule.includes("activityKey.startsWith('quran-ayah-repeat-') ? null : activityKey"), 'Concurrent duplicate submissions must be coalesced without suppressing intentional Quran repeat taps');
assert.ok(accountModule.includes("neon.rpc('create_family'") && accountModule.includes("neon.rpc('join_family'"), 'Family creation and invitation joining must use secured RPCs');
assert.ok(html.includes('id="familyLeaderboard"'), 'Family competition leaderboard UI must be present');
assert.ok(familyMigration.includes('auth.user_id()') && familyMigration.includes('public.is_family_member'), 'Family data must be protected by authenticated RLS policies');
assert.ok(familyMigration.includes('GRANT SELECT (id, name, owner_user_id, created_at, archived_at)'), 'Invite hashes must not be readable through the Data API');
assert.ok(familyMigration.includes("p_activity_key IN ('quiz-quran','quiz-seerah','quiz-azkar')"), 'The original scoring migration must retain its supported quiz categories');
assert.ok(scoreMigration.includes('pg_advisory_xact_lock'), 'Daily score awards must be serialized to prevent concurrent cap bypasses');
assert.ok(mixedScoreMigration.includes("p_activity_key IN ('quiz-quran','quiz-seerah','quiz-azkar','quiz-all')"), 'The forward scoring migration must support the mixed quiz category');
assert.ok(app.includes('await recordMyActivity(`quiz-${activeQuizCategory}`'), 'Quiz results must wait for server confirmation before showing success');
assert.ok(app.includes('myActivitiesReportSummary') && app.includes("document.getElementById('myActivitiesPeriod')?.addEventListener('change', renderMyActivities)"), 'Activity reports must respond to the selected date range');
assert.ok(app.includes('function getXpLevelProgress(totalXp = 0)'), 'XP levels must use a cumulative progression formula');
assert.ok(app.includes('myWeeklyChallenges') && app.includes('myAchievements'), 'Weekly goals and achievements must render in the activity view');
assert.ok(app.includes("recordMyActivity('prayer-' + prayerKey") && !app.includes("progress?.schemaReady) recordMyActivity('prayer-'"), 'Prayer scoring must not be silently skipped while the progress panel is refreshing');
assert.ok(app.includes("sebha-${state.sebha.index}-${milestone}") && !app.includes('trackMushafReadingPage') && !app.includes('quran-page-${page}'), 'Sebha milestones may award points, but Quran reading must not submit score events');
assert.ok(accountModule.includes('accountState.refreshActivity') && accountModule.includes('totalPoints'), 'Activity history must be refreshed from the server and retain all-time totals after restart');
assert.ok(activityScoringMigration.includes("'^sebha-"), 'Existing Sebha milestone scoring must remain supported');
assert.ok(quranReadingPointsMigration.includes('CREATE OR REPLACE FUNCTION public.record_activity') && quranReadingPointsMigration.includes("'^sebha-") && quranReadingPointsMigration.includes("'quiz-quran'"), 'Forward migration must preserve Sebha and Quran quiz scoring');
assert.ok(!quranReadingPointsMigration.includes('quran-page-') && !quranReadingPointsMigration.includes('quran-ayah-repeat-') && !quranReadingPointsMigration.includes('quran-complete-surah-'), 'Quran reading must never award competition points');
assert.ok(accountModule.includes("select('id,activity_key,activity_date,points,xp_points,created_at')"), 'Activity history must load server-calculated XP values');
assert.ok(accountModule.includes('async function loadProgress()') && accountModule.includes('currentStreak') && accountModule.includes('bestStreak'), 'Personal XP and streak progress must come from server summaries');
assert.ok(accountModule.includes('familyLeaderboardPeriod') && accountModule.includes("period === 'week'") && accountModule.includes("period === 'month'"), 'Family leaderboard must support date ranges');
assert.ok(html.includes('id="myXpTotal"') && html.includes('id="myXpBar"') && html.includes('id="myWeeklyChallenges"') && html.includes('id="myAchievements"'), 'XP progression, weekly goals and achievements must have UI targets');
assert.ok(html.includes('id="familyLeaderboardPeriod"'), 'Family leaderboard must expose a time-range selector');
assert.ok(xpMigration.includes('ADD COLUMN IF NOT EXISTS xp_points') && xpMigration.includes('ADD COLUMN IF NOT EXISTS xp_total'), 'XP migration must add separate event and daily XP totals');
assert.ok(xpMigration.includes('pg_advisory_xact_lock') && xpMigration.includes('ON CONFLICT DO NOTHING'), 'XP scoring must retain concurrency locking and idempotent retries');
assert.ok(!/daily_points_limit_reached|daily_azkar_activity_limit_reached|300\\s*-\\s*v_existing_xp|v_repeat_count\\s*>=\\s*100|v_repeat_count\\s*<\\s*10/.test(xpMigration), 'Scoring must not impose daily caps or diminishing returns');
assert.ok(xpMigration.includes('v_streak_bonus := v_streak * 2') && !xpMigration.includes('LEAST('), 'Streak XP must grow without an artificial ceiling');
assert.ok(xpMigration.includes('quran_reference_invalid') && xpMigration.includes('10[0-9]|11[0-4]'), 'Quran scoring keys must reject invalid Surah and ayah references');
assert.ok(activityScoringMigration.includes('CREATE OR REPLACE FUNCTION public.record_activity') && activityScoringMigration.includes('pg_advisory_xact_lock'), 'Activity scoring forward migration must preserve secure, serialized server-side awards');
assert.ok(xpMigration.includes("'prayer-Fajr','prayer-Dhuhr','prayer-Asr','prayer-Maghrib','prayer-Isha'"), 'Prayer check-ins must have fixed server-side scoring');
assert.ok(fs.readFileSync('styles.css', 'utf8').includes('.weekly-challenges-grid') && fs.readFileSync('styles.css', 'utf8').includes('.achievement-item.is-unlocked'), 'New progression panels must have responsive styling');


assert.ok(familyMigration.includes('FROM PUBLIC, anonymous'), 'Family RPCs must not be executable by anonymous or PUBLIC roles');

assert.ok(html.includes('id="accountVerifyEmailForm"') && html.includes('id="accountVerificationCode"'), 'Email verification must have an OTP entry form');
assert.ok(accountModule.includes("auth.emailOtp.verifyEmail({ email, otp })"), 'Account UI must verify email OTPs');
assert.ok(accountModule.includes("type: 'email-verification'"), 'Account UI must request email-verification OTPs');
assert.ok(nativeNeonBridge.includes("CapacitorNeon.verifyOtp({ email, token: otp, type: 'signup' })"), 'Native verification must use the signup OTP flow');
assert.ok(nativeNeonBridge.includes('/email-otp/send-verification-otp'), 'Native app must be able to resend verification OTPs');


assert.ok(html.includes('id="mushafPages"') && html.includes('mushafPreviousPage') && html.includes('mushafNextPage'), 'Quran reader must render and navigate continuous authentic Mushaf page artwork');
assert.ok(html.includes('id="mushafSurahSelect"') && html.includes('id="mushafAyahNumber"') && html.includes('id="mushafFindAyah"'), 'Mushaf reader must expose Surah and ayah lookup controls');
assert.ok(app.includes("document.getElementById('mushafSurahSelect')") && app.includes("document.getElementById('mushafAyahNumber')"), 'Mushaf lookup must bind the Surah and ayah controls');
assert.ok(app.includes('api.alquran.cloud/v1/ayah/') && app.includes('payload?.data?.page') && app.includes('renderMushafPage(page)'), 'Mushaf lookup must resolve an ayah to its authentic page image');
assert.ok(app.includes('ayahNumber > surah.ayahs') && app.includes("event.key === 'Enter'"), 'Mushaf lookup must validate ayah bounds and support Enter');
assert.ok(app.includes('https://raw.githubusercontent.com/mushafdatabase/MushafDatabase-Ligature-Based-SVG/main/SVG%20V1.0/') && app.includes("String(page).padStart(3, '0')") && app.includes('redro_mushaf_page_v1'), 'Mushaf reader must load font-independent vector path pages and persist the last page');
assert.ok(html.includes('id="mushafPages"') && html.includes('mushaf-page-frame') && css.includes('.mushaf-page-image'), 'Mushaf reader must render responsive continuous page artwork');

assert.ok(!app.includes('quran-ayah-repeat-') && !app.includes('observeQuranReading') && !app.includes('QURAN_COMPLETIONS_KEY'), 'Legacy per-ayah and per-surah read tracking must be removed');

assert.ok(!html.includes('يحتاج هذا الجهاز إلى تحديث WebView'), 'Startup fallback must not falsely diagnose arbitrary errors as an outdated WebView');
assert.ok(html.includes('event.target.tagName === \'SCRIPT\''), 'Startup fallback must distinguish failed script loads from ordinary runtime or image errors');
assert.ok(html.includes('تأخر تشغيل التطبيق. تحقق من اتصال الإنترنت'), 'Startup timeout must provide an actionable loading message');

assert.ok(css.includes('body:has(#quran.active) #quran .mushaf-page-frame') && css.includes('object-fit:contain'), 'Quran reader must use an immersive full-page viewport without cropping the Mushaf page');
assert.ok(app.includes('let mushafZoom = 1;'), 'Mushaf must open at full-page fit by default');

assert.ok(app.includes('IntersectionObserver') && app.includes('loading = \'lazy\''), 'Mushaf pages must load progressively as images while scrolling');
assert.ok(app.includes('mushaf-page-item') && app.includes('data-src') && app.includes('scrollIntoView'), 'Mushaf reader must support continuous page scrolling and page jumps');

