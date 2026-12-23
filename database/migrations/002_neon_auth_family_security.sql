-- Redro Islamic: Neon Auth identity mapping, family access policies, and server-side scoring.
-- Run after 001_family_competition.sql on a database with Neon Auth provisioned.
-- Points are game scores only; the database never imports local pre-login activity.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS auth_user_id uuid;

ALTER TABLE public.app_users
  ALTER COLUMN google_subject DROP NOT NULL;

ALTER TABLE public.app_users
  ALTER COLUMN auth_user_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS app_users_auth_user_id_key
  ON public.app_users(auth_user_id);

ALTER TABLE public.app_users
  ADD CONSTRAINT app_users_auth_user_id_fkey
  FOREIGN KEY (auth_user_id) REFERENCES neon_auth."user"(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS activity_events_daily_once_key
  ON public.activity_events(family_id, user_id, activity_date, activity_key)
  WHERE activity_key NOT LIKE 'quran-ayah-repeat-%';

CREATE UNIQUE INDEX IF NOT EXISTS activity_events_surah_once_key
  ON public.activity_events(family_id, user_id, activity_key)
  WHERE activity_key LIKE 'quran-complete-surah-%';

ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_score_summaries ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_family_member(p_family_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.family_members fm
    WHERE fm.family_id = p_family_id AND fm.user_id = auth.user_id()::uuid
  );
$$;

DROP POLICY IF EXISTS app_users_select_self_or_family ON public.app_users;
DROP POLICY IF EXISTS family_groups_select_members ON public.family_groups;
DROP POLICY IF EXISTS family_members_select_family ON public.family_members;
DROP POLICY IF EXISTS activity_events_select_family ON public.activity_events;
DROP POLICY IF EXISTS daily_score_summaries_select_family ON public.daily_score_summaries;

CREATE POLICY app_users_select_self_or_family ON public.app_users
  FOR SELECT TO authenticated
  USING (
    auth_user_id = auth.user_id()::uuid
    OR EXISTS (
      SELECT 1 FROM public.family_members fm
      WHERE fm.user_id = app_users.id AND public.is_family_member(fm.family_id)
    )
  );

CREATE POLICY family_groups_select_members ON public.family_groups
  FOR SELECT TO authenticated USING (public.is_family_member(id));

CREATE POLICY family_members_select_family ON public.family_members
  FOR SELECT TO authenticated USING (public.is_family_member(family_id));

CREATE POLICY activity_events_select_family ON public.activity_events
  FOR SELECT TO authenticated USING (public.is_family_member(family_id));

CREATE POLICY daily_score_summaries_select_family ON public.daily_score_summaries
  FOR SELECT TO authenticated USING (public.is_family_member(family_id));

GRANT USAGE ON SCHEMA public TO authenticated;
REVOKE ALL ON public.app_users, public.family_groups, public.family_members,
  public.activity_events, public.daily_score_summaries FROM anonymous;

REVOKE SELECT, INSERT, UPDATE, DELETE ON public.app_users, public.family_groups,
  public.family_members, public.activity_events, public.daily_score_summaries
  FROM authenticated;

GRANT SELECT (id, display_name, avatar_url) ON public.app_users TO authenticated;
GRANT SELECT (id, name, owner_user_id, created_at, archived_at)
  ON public.family_groups TO authenticated;
GRANT SELECT (family_id, user_id, role, joined_at)
  ON public.family_members TO authenticated;
GRANT SELECT (id, family_id, user_id, activity_key, activity_date, points, created_at)
  ON public.activity_events TO authenticated;
GRANT SELECT (family_id, user_id, score_date, points_total, updated_at)
  ON public.daily_score_summaries TO authenticated;

CREATE OR REPLACE FUNCTION public.ensure_app_user() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_auth_id uuid := auth.user_id()::uuid;
  v_name text;
  v_avatar text;
BEGIN
  IF v_auth_id IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '28000';
  END IF;

  SELECT u.name, u.image INTO v_name, v_avatar
  FROM neon_auth."user" u WHERE u.id = v_auth_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'authenticated_user_not_found' USING ERRCODE = '28000';
  END IF;

  INSERT INTO public.app_users (id, auth_user_id, display_name, avatar_url)
  VALUES (v_auth_id, v_auth_id,
          COALESCE(NULLIF(trim(v_name), ''), 'مستخدم Redro'), v_avatar)
  ON CONFLICT (auth_user_id) DO UPDATE
    SET display_name = EXCLUDED.display_name,
        avatar_url = EXCLUDED.avatar_url,
        updated_at = now();

  RETURN v_auth_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_family(p_name text)
RETURNS TABLE(family_id uuid, invite_code text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user_id uuid;
  v_code text := upper(encode(gen_random_bytes(6), 'hex'));
  v_family_id uuid;
BEGIN
  v_user_id := public.ensure_app_user();

  IF p_name IS NULL OR char_length(trim(p_name)) NOT BETWEEN 2 AND 60 THEN
    RAISE EXCEPTION 'family_name_invalid' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.family_groups (name, owner_user_id, invite_code_hash)
  VALUES (trim(p_name), v_user_id, encode(digest(v_code, 'sha256'), 'hex'))
  RETURNING id INTO v_family_id;

  INSERT INTO public.family_members (family_id, user_id, role)
  VALUES (v_family_id, v_user_id, 'owner');

  RETURN QUERY SELECT v_family_id, v_code;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_family(p_invite_code text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user_id uuid;
  v_family_id uuid;
BEGIN
  v_user_id := public.ensure_app_user();

  IF p_invite_code IS NULL OR char_length(trim(p_invite_code)) NOT BETWEEN 8 AND 32 THEN
    RAISE EXCEPTION 'invite_code_invalid' USING ERRCODE = '22023';
  END IF;

  SELECT fg.id INTO v_family_id
  FROM public.family_groups fg
  WHERE fg.invite_code_hash = encode(digest(upper(trim(p_invite_code)), 'sha256'), 'hex')
    AND fg.archived_at IS NULL;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'invite_code_not_found' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.family_members (family_id, user_id, role)
  VALUES (v_family_id, v_user_id, 'member')
  ON CONFLICT (family_id, user_id) DO NOTHING;

  RETURN v_family_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_activity(
  p_family_id uuid,
  p_activity_key text,
  p_points integer,
  p_idempotency_key uuid,
  p_activity_date date DEFAULT CURRENT_DATE
) RETURNS TABLE(event_id uuid, points_total integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user_id uuid;
  v_points integer;
  v_event_id uuid;
  v_total integer;
BEGIN
  v_user_id := public.ensure_app_user();

  IF NOT EXISTS (
    SELECT 1 FROM public.family_members fm
    WHERE fm.family_id = p_family_id AND fm.user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'family_membership_required' USING ERRCODE = '42501';
  END IF;

  IF p_activity_key IS NULL OR char_length(p_activity_key) NOT BETWEEN 1 AND 80
     OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'activity_payload_invalid' USING ERRCODE = '22023';
  END IF;

  IF p_activity_date IS NULL OR p_activity_date NOT BETWEEN CURRENT_DATE - 1 AND CURRENT_DATE + 1 THEN
    RAISE EXCEPTION 'activity_date_out_of_range' USING ERRCODE = '22023';
  END IF;

  IF p_activity_key LIKE 'deed-%' THEN
    v_points := 2;
  ELSIF p_activity_key LIKE 'azkar-category-%' THEN
    v_points := 5;
  ELSIF p_activity_key LIKE 'azkar-%' THEN
    v_points := 1;
  ELSIF p_activity_key LIKE 'quran-ayah-repeat-%' THEN
    v_points := 1;
  ELSIF p_activity_key LIKE 'quran-complete-surah-%' THEN
    v_points := 5;
  ELSIF p_activity_key IN ('quiz-quran','quiz-seerah','quiz-azkar') AND p_points BETWEEN 0 AND 10 AND p_points % 2 = 0 THEN
    v_points := p_points;
  ELSE
    RAISE EXCEPTION 'activity_type_or_points_invalid' USING ERRCODE = '22023';
  END IF;

  -- Serialize score awards for this user, family, and local activity date.
  -- This prevents concurrent requests from both passing the daily 500-point check.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_family_id::text || ':' || v_user_id::text || ':' || p_activity_date::text,
      0
    )
  );

  IF EXISTS (
    SELECT 1 FROM public.activity_events ae
    WHERE ae.user_id = v_user_id AND ae.idempotency_key = p_idempotency_key
  ) THEN
    SELECT COALESCE(ds.points_total, 0) INTO v_total
    FROM public.daily_score_summaries ds
    WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
      AND ds.score_date = p_activity_date;
    RETURN QUERY SELECT NULL::uuid, COALESCE(v_total, 0);
    RETURN;
  END IF;

  SELECT COALESCE(ds.points_total, 0) INTO v_total
  FROM public.daily_score_summaries ds
  WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
    AND ds.score_date = p_activity_date;

  IF COALESCE(v_total, 0) + v_points > 500 THEN
    RAISE EXCEPTION 'daily_points_limit_reached' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.activity_events
    (family_id, user_id, activity_key, activity_date, points, idempotency_key)
  VALUES
    (p_family_id, v_user_id, p_activity_key, p_activity_date, v_points, p_idempotency_key)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NOT NULL THEN
    INSERT INTO public.daily_score_summaries
      (family_id, user_id, score_date, points_total)
    VALUES (p_family_id, v_user_id, p_activity_date, v_points)
    ON CONFLICT (family_id, user_id, score_date)
    DO UPDATE SET
      points_total = public.daily_score_summaries.points_total + EXCLUDED.points_total,
      updated_at = now();
  END IF;

  SELECT COALESCE(ds.points_total, 0) INTO v_total
  FROM public.daily_score_summaries ds
  WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
    AND ds.score_date = p_activity_date;

  RETURN QUERY SELECT v_event_id, COALESCE(v_total, 0);
END;
$$;

REVOKE EXECUTE ON FUNCTION
  public.ensure_app_user(),
  public.is_family_member(uuid),
  public.create_family(text),
  public.join_family(text),
  public.record_activity(uuid, text, integer, uuid, date)
  FROM PUBLIC, anonymous;

GRANT EXECUTE ON FUNCTION public.ensure_app_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_family_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_family(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_family(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_activity(uuid, text, integer, uuid, date) TO authenticated;
