-- Redro Islamic family competition base schema for the dedicated Neon project.
-- Apply before 002_neon_auth_family_security.sql; never run against an unrelated database.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS family_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  owner_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  invite_code_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS family_members (
  family_id UUID NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner','member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id,user_id)
);

CREATE TABLE IF NOT EXISTS activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL,
  user_id UUID NOT NULL,
  activity_key TEXT NOT NULL CHECK (char_length(activity_key) BETWEEN 1 AND 80),
  activity_date DATE NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  points INTEGER NOT NULL CHECK (points BETWEEN 0 AND 100),
  idempotency_key UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (family_id,user_id)
    REFERENCES family_members(family_id,user_id) ON DELETE CASCADE,
  UNIQUE (user_id,idempotency_key)
);

CREATE INDEX IF NOT EXISTS activity_events_family_date_idx
  ON activity_events (family_id,activity_date DESC);
CREATE INDEX IF NOT EXISTS activity_events_user_date_idx
  ON activity_events (user_id,activity_date DESC);

CREATE TABLE IF NOT EXISTS daily_score_summaries (
  family_id UUID NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  score_date DATE NOT NULL,
  points_total INTEGER NOT NULL DEFAULT 0 CHECK (points_total >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id,user_id,score_date)
);
