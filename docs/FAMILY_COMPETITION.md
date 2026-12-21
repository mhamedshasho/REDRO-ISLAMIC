# Redro Islamic — Family Competition

## Product rules
- The app remains usable without signing in. Google sign-in is optional and is only needed for family groups and cross-device sync.
- Existing local progress is never deleted or replaced during sign-in. Merge is additive and idempotent.
- Family activity is self-reported. Do not describe it as verified proof of worship.
- Points are fictional game points for friendly motivation only. They are not hasanat, reward, or a religious measurement. Never call them "actual hasanat".
- No public/global leaderboard. Scores are visible only to members of the same family group.
- Users can leave a family group and request account/data deletion.

## Current database
The dedicated Neon project is **Redro Islamic**, PostgreSQL 18, default branch **production**. It is separate from Redro Aleppo Center Cash.

Schema:
- app_users: Google subject identifier and public profile fields.
- family_groups: family group and hashed invitation code.
- family_members: membership and role.
- activity_events: idempotent, dated activity records and demo points.
- daily_score_summaries: daily totals for efficient leaderboards.

Migration source: `database/migrations/001_family_competition.sql`.

## Security requirements before enabling Google sign-in
Neon is a database, not an identity provider. The Android/web client MUST NOT receive a Neon connection string, database password, or unrestricted SQL endpoint.

A trusted server API must:
1. Verify Google ID tokens server-side against the configured OAuth client audience and issuer.
2. Use server-only DATABASE_URL and keep it out of all `NEXT_PUBLIC_*` variables and APK assets.
3. Derive user identity from the verified token, never from a client-supplied user ID.
4. Enforce family membership on every read/write; owners alone may manage group settings/invitations.
5. Hash invite codes at rest, rate-limit join attempts, and use short-lived/rotatable invitations.
6. Assign points on the server from a versioned allowlist. Reject client-supplied point values.
7. Use idempotency keys to prevent duplicate score submissions.
8. Keep a clear privacy notice and deletion flow.

## Demo scoring policy (not religious reward)
Suggested fixed values for fair, predictable competition:
- Prayer checklist completion: 10 points per marked prayer, maximum 50/day.
- Morning adhkar completion: 10/day.
- Evening adhkar completion: 10/day.
- Daily deeds checklist: 5/day per configured task, with a daily cap.
- Quran reading session: 5/session, capped at 10/day.

The UI must always display: **"النقاط افتراضية للتنافس فقط، وليست مقياساً للحسنات أو الثواب عند الله."**
These are game mechanics, not religious rulings. Do not rank users' faith or worth.

## Remaining deployment configuration
Google OAuth Web client ID, Android OAuth client/package + SHA fingerprints, trusted API deployment, and server-side Neon connection secret are not configured in this repository yet. Do not ship a sign-in button that appears functional until these are configured and tested.