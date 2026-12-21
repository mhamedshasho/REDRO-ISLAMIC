# Redro Islamic — Local Progress and Family Competition

## Current product rules
- The app works without an account or sign-in.
- Google sign-in and Google OAuth are out of scope. Do not add a Google sign-in button, credentials, or setup steps.
- Current activity history and demo points remain local to the device.
- Family cloud sync is deferred until a separate, low-effort authentication decision is made.
- Family activity is self-reported. Do not describe it as verified proof of worship.
- Points are fictional game points for friendly motivation only. They are not hasanat, reward, or a religious measurement.
- No public/global leaderboard. Scores must never rank users' faith or worth.

## Current database
The dedicated Neon project **Redro Islamic** is retained for possible future family features. It is separate from Redro Aleppo Center Cash.

Schema currently reserved for future use:
- app_users
- family_groups
- family_members
- activity_events
- daily_score_summaries

These tables are not connected to the shipped app. The app must not require them for local use.

Migration source: `database/migrations/001_family_competition.sql`.

## Local demo scoring
Points shown in the app are randomized game points only. Keep the disclaimer visible:
**"النقاط افتراضية وعشوائية للتنافس فقط، وليست مقياساً للحسنات أو الثواب عند الله."**

Local activity history is stored on the device and included in the existing offline backup. Do not describe local scores as synced or verified.

## Future work
Any future family sync must be optional, must not block core app use, and must not introduce Google sign-in without a new explicit product decision. Keep all database credentials on a trusted server; never bundle secrets into the APK.
