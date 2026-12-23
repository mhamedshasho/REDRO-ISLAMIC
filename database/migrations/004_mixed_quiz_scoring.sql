-- Redro Islamic: serialize daily score awards and support the mixed quiz category.
-- Apply after 002_neon_auth_family_security.sql (and after 003 if already applied).
-- This migration only replaces the score RPC; it does not alter or delete user data.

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
  ELSIF p_activity_key IN ('quiz-quran','quiz-seerah','quiz-azkar','quiz-all') AND p_points BETWEEN 0 AND 10 AND p_points % 2 = 0 THEN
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
