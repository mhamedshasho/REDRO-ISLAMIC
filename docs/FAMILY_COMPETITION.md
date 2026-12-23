# Redro Islamic — Local Progress, Quran Completion and Quiz

## Product rules
- The app works without an account or sign-in.
- Google sign-in and Google OAuth are out of scope. Do not add Google sign-in buttons, credentials, or setup steps.
- Current activity history, Quran completion markers, quiz attempts and demo points remain local to the device.
- Family cloud sync and verified cross-device scoring are deferred.
- Family activity is self-reported and local markers are not proof that someone actually read or completed an activity.
- Points are fictional game points for friendly motivation only. They are not hasanat, reward, or a religious measurement.
- Do not rank users' faith or worth.

## Current scoring rules
- Opening a Surah gives **0 points**.
- Completing Al-Fatiha: **5 points**.
- Completing another Surah: `round(number of ayat × 0.55)`, minimum 5, maximum 180.
- Each completed individual dhikr: 1 point.
- Completing a full adhkar category: 5 points.
- Completing a daily deed: 2 points.
- Quiz: 2 points per correct answer; one recorded attempt per quiz category per day, including a zero-score attempt.
- Quran completion is awarded once per Surah on this device. The completion action appears after the reader has scrolled through all ayat and reached the end of the reading area.
- Points and award values are shown in **أعمالي**, not on the Quran reading or quiz question screens. The page includes a breakdown for Quran completion, quizzes, adhkar and daily deeds.
- Keep this disclaimer visible: **"النقاط افتراضية ومحددة للتنافس والتحفيز فقط، وليست مقياساً للحسنات أو الثواب عند الله."**

## Quiz question source
The initial quiz uses a bundled JSON question API at `quiz/questions.json`, covering Quran, Seerah and adhkar. Each answer includes a short explanation and source note. The app loads this bundled data asynchronously, validates its schema and field lengths, safely escapes question and answer text before rendering, and falls back to the in-code question bank if the JSON request is unavailable. This is a local/offline content API, not a third-party hosted quiz service; no external API key or user setup is required.

## Anti-cheat limitations
The local app prevents accidental repeat awards by storing completed Surahs and quiz attempts. This is a fairness measure, **not server-enforced anti-cheat**: a user with control of the device can modify or clear local storage. Secure family competition requires authenticated identities and server-side validation. Do not claim that local-only scores are tamper-proof.

## Database
The dedicated Neon project **Redro Islamic** is separate from Redro Aleppo Center Cash. Its family tables are reserved for a future optional server-backed feature and are not required by the app. No Google-specific identity field is used by the current product design.

Migration source: `database/migrations/001_family_competition.sql`.

Never bundle database credentials or private API keys into the Android APK.
