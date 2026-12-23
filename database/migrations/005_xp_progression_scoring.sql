-- Redro Islamic: separate competition points from personal XP progression.
-- Apply after 004_mixed_quiz_scoring.sql. Forward-only; existing activity history is preserved.

ALTER TABLE public.activity_events
  ADD COLUMN IF NOT EXISTS xp_points integer NOT NULL DEFAULT 0;

ALTER TABLE public.daily_score_summaries
  ADD COLUMN IF NOT EXISTS xp_total integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS current_streak integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS streak_bonus integer NOT NULL DEFAULT 0;

DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'activity_events_xp_points_range') THEN
    ALTER TABLE public.activity_events
      ADD CONSTRAINT activity_events_xp_points_range CHECK (xp_points BETWEEN 0 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'daily_score_xp_total_nonnegative') THEN
    ALTER TABLE public.daily_score_summaries
      ADD CONSTRAINT daily_score_xp_total_nonnegative CHECK (xp_total >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'daily_score_streak_nonnegative') THEN
    ALTER TABLE public.daily_score_summaries
      ADD CONSTRAINT daily_score_streak_nonnegative CHECK (current_streak >= 0 AND streak_bonus >= 0);
  END IF;
END;
$migration$;

-- Preserve all existing competition records; legacy XP starts at a neutral 1:1 conversion.
UPDATE public.activity_events SET xp_points = points;
UPDATE public.daily_score_summaries
SET xp_total = points_total
WHERE xp_total = 0 AND points_total > 0;

CREATE OR REPLACE FUNCTION public.record_activity(
  p_family_id uuid,
  p_activity_key text,
  p_points integer,
  p_idempotency_key uuid,
  p_activity_date date DEFAULT CURRENT_DATE
) RETURNS TABLE(event_id uuid, points_total integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
DECLARE
  v_user_id uuid;
  v_points integer := 0;
  v_xp integer := 0;
  v_event_id uuid;
  v_total integer := 0;
  v_existing_xp integer := 0;
  v_repeat_count integer := 0;
  v_azkar_count integer := 0;
  v_surah_number integer := 0;
  v_ayah_number integer := 0;
  v_streak integer := 1;
  v_streak_bonus integer := 0;
  v_day_exists boolean := false;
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

  -- Fixed server-owned values for activity types; quiz scores are bounded and category-weighted.
  IF p_activity_key IN ('prayer-Fajr','prayer-Dhuhr','prayer-Asr','prayer-Maghrib','prayer-Isha') THEN
    v_points := 4;
    v_xp := 8;
  ELSIF p_activity_key ~ '^deed-(0|[1-9]|1[01])$' THEN
    v_points := 2;
    v_xp := 4;
  ELSIF p_activity_key ~ '^azkar-category-[A-Za-z0-9_-]{1,45}$' THEN
    v_points := 5;
    v_xp := 10;
  ELSIF p_activity_key ~ '^azkar-[A-Za-z0-9_-]{1,45}-[0-9]{1,3}$' THEN
    v_points := 1;
    v_xp := 2;
  ELSIF p_activity_key ~ '^quran-ayah-repeat-[0-9]{1,3}-[0-9]{1,3}
    v_points := 5;
    v_xp := 15;
  ELSIF p_activity_key IN ('quiz-quran','quiz-seerah','quiz-azkar','quiz-all')
        AND p_points BETWEEN 0 AND 10 AND p_points % 2 = 0 THEN
    v_points := p_points;
    v_xp := round(p_points * CASE p_activity_key
      WHEN 'quiz-quran' THEN 1.20
      WHEN 'quiz-seerah' THEN 1.10
      WHEN 'quiz-azkar' THEN 1.00
      ELSE 1.25
    END)::integer + CASE WHEN p_points = 10 THEN 3 ELSE 0 END;
  ELSE
    RAISE EXCEPTION 'activity_type_or_points_invalid' USING ERRCODE = '22023';
  END IF;

  -- One lock per member/family/local day serializes caps, streaks and repeat calculations.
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

  -- Quran repeat rewards diminish and are capped across all ayahs for the local day.
  IF p_activity_key LIKE 'quran-ayah-repeat-%' THEN
    SELECT count(*) INTO v_repeat_count
    FROM public.activity_events ae
    WHERE ae.family_id = p_family_id AND ae.user_id = v_user_id
      AND ae.activity_date = p_activity_date
      AND ae.activity_key LIKE 'quran-ayah-repeat-%';
    IF v_repeat_count >= 100 THEN
      v_points := 0;
      v_xp := 0;
    ELSE
      SELECT count(*) INTO v_repeat_count
      FROM public.activity_events ae
      WHERE ae.family_id = p_family_id AND ae.user_id = v_user_id
        AND ae.activity_date = p_activity_date
        AND ae.activity_key = p_activity_key;
      v_points := CASE WHEN v_repeat_count < 3 THEN 1 ELSE 0 END;
      v_xp := CASE WHEN v_repeat_count < 10 THEN 2 ELSE 0 END;
    END IF;
  END IF;

  IF p_activity_key LIKE 'azkar-%' THEN
    SELECT count(*) INTO v_azkar_count
    FROM public.activity_events ae
    WHERE ae.family_id = p_family_id AND ae.user_id = v_user_id
      AND ae.activity_date = p_activity_date AND ae.activity_key LIKE 'azkar-%';
    IF v_azkar_count >= 30 THEN
      RAISE EXCEPTION 'daily_azkar_activity_limit_reached' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT ds.points_total, ds.xp_total INTO v_total, v_existing_xp
  FROM public.daily_score_summaries ds
  WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
    AND ds.score_date = p_activity_date
  FOR UPDATE;
  v_day_exists := FOUND;
  v_total := COALESCE(v_total, 0);
  v_existing_xp := COALESCE(v_existing_xp, 0);

  IF v_total + v_points > 150 THEN
    RAISE EXCEPTION 'daily_points_limit_reached' USING ERRCODE = '22023';
  END IF;

  -- Award one streak bonus per active day, capped at 10 XP.
  IF NOT v_day_exists THEN
    SELECT ds.current_streak INTO v_streak
    FROM public.daily_score_summaries ds
    WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
      AND ds.score_date = p_activity_date - 1;
    IF FOUND THEN
      v_streak := COALESCE(v_streak, 0) + 1;
    ELSE
      v_streak := 1;
    END IF;
    v_streak_bonus := LEAST(10, v_streak * 2);
  ELSE
    SELECT COALESCE(NULLIF(ds.current_streak, 0), 1) INTO v_streak
    FROM public.daily_score_summaries ds
    WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
      AND ds.score_date = p_activity_date;
  END IF;

  -- XP is independent from family points and has its own daily ceiling.
  v_xp := LEAST(v_xp, GREATEST(0, 300 - v_existing_xp - v_streak_bonus));
  v_streak_bonus := LEAST(v_streak_bonus, GREATEST(0, 300 - v_existing_xp - v_xp));

  INSERT INTO public.activity_events
    (family_id, user_id, activity_key, activity_date, points, xp_points, idempotency_key)
  VALUES
    (p_family_id, v_user_id, p_activity_key, p_activity_date, v_points, v_xp, p_idempotency_key)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NOT NULL THEN
    INSERT INTO public.daily_score_summaries
      (family_id, user_id, score_date, points_total, xp_total, current_streak, streak_bonus)
    VALUES
      (p_family_id, v_user_id, p_activity_date, v_points,
       v_xp + v_streak_bonus, v_streak, v_streak_bonus)
    ON CONFLICT (family_id, user_id, score_date)
    DO UPDATE SET
      points_total = public.daily_score_summaries.points_total + EXCLUDED.points_total,
      xp_total = public.daily_score_summaries.xp_total + EXCLUDED.xp_total,
      current_streak = GREATEST(public.daily_score_summaries.current_streak, EXCLUDED.current_streak),
      streak_bonus = public.daily_score_summaries.streak_bonus + EXCLUDED.streak_bonus,
      updated_at = now();
  END IF;

  SELECT COALESCE(ds.points_total, 0) INTO v_total
  FROM public.daily_score_summaries ds
  WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
    AND ds.score_date = p_activity_date;

  RETURN QUERY SELECT v_event_id, COALESCE(v_total, 0);
END;
$function$;

-- Expand authenticated column grants; existing RLS policies remain in force.
GRANT SELECT (id, family_id, user_id, activity_key, activity_date, points, xp_points, created_at)
  ON public.activity_events TO authenticated;
GRANT SELECT (family_id, user_id, score_date, points_total, xp_total, current_streak, streak_bonus, updated_at)
  ON public.daily_score_summaries TO authenticated;
 THEN
    v_surah_number := split_part(p_activity_key, '-', 4)::integer;
    v_ayah_number := split_part(p_activity_key, '-', 5)::integer;
    IF v_surah_number NOT BETWEEN 1 AND 114 OR v_ayah_number NOT BETWEEN 1 AND 286 THEN
      RAISE EXCEPTION 'quran_reference_invalid' USING ERRCODE = '22023';
    END IF;
    v_points := 1;
    v_xp := 2;
  ELSIF p_activity_key ~ '^quran-complete-surah-([1-9]|[1-9][0-9]|10[0-9]|11[0-4])
    v_points := 5;
    v_xp := 15;
  ELSIF p_activity_key IN ('quiz-quran','quiz-seerah','quiz-azkar','quiz-all')
        AND p_points BETWEEN 0 AND 10 AND p_points % 2 = 0 THEN
    v_points := p_points;
    v_xp := round(p_points * CASE p_activity_key
      WHEN 'quiz-quran' THEN 1.20
      WHEN 'quiz-seerah' THEN 1.10
      WHEN 'quiz-azkar' THEN 1.00
      ELSE 1.25
    END)::integer + CASE WHEN p_points = 10 THEN 3 ELSE 0 END;
  ELSE
    RAISE EXCEPTION 'activity_type_or_points_invalid' USING ERRCODE = '22023';
  END IF;

  -- One lock per member/family/local day serializes caps, streaks and repeat calculations.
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

  -- Quran repeat rewards diminish and are capped across all ayahs for the local day.
  IF p_activity_key LIKE 'quran-ayah-repeat-%' THEN
    SELECT count(*) INTO v_repeat_count
    FROM public.activity_events ae
    WHERE ae.family_id = p_family_id AND ae.user_id = v_user_id
      AND ae.activity_date = p_activity_date
      AND ae.activity_key LIKE 'quran-ayah-repeat-%';
    IF v_repeat_count >= 100 THEN
      v_points := 0;
      v_xp := 0;
    ELSE
      SELECT count(*) INTO v_repeat_count
      FROM public.activity_events ae
      WHERE ae.family_id = p_family_id AND ae.user_id = v_user_id
        AND ae.activity_date = p_activity_date
        AND ae.activity_key = p_activity_key;
      v_points := CASE WHEN v_repeat_count < 3 THEN 1 ELSE 0 END;
      v_xp := CASE WHEN v_repeat_count < 10 THEN 2 ELSE 0 END;
    END IF;
  END IF;

  IF p_activity_key LIKE 'azkar-%' THEN
    SELECT count(*) INTO v_azkar_count
    FROM public.activity_events ae
    WHERE ae.family_id = p_family_id AND ae.user_id = v_user_id
      AND ae.activity_date = p_activity_date AND ae.activity_key LIKE 'azkar-%';
    IF v_azkar_count >= 30 THEN
      RAISE EXCEPTION 'daily_azkar_activity_limit_reached' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT ds.points_total, ds.xp_total INTO v_total, v_existing_xp
  FROM public.daily_score_summaries ds
  WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
    AND ds.score_date = p_activity_date
  FOR UPDATE;
  v_day_exists := FOUND;
  v_total := COALESCE(v_total, 0);
  v_existing_xp := COALESCE(v_existing_xp, 0);

  IF v_total + v_points > 150 THEN
    RAISE EXCEPTION 'daily_points_limit_reached' USING ERRCODE = '22023';
  END IF;

  -- Award one streak bonus per active day, capped at 10 XP.
  IF NOT v_day_exists THEN
    SELECT ds.current_streak INTO v_streak
    FROM public.daily_score_summaries ds
    WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
      AND ds.score_date = p_activity_date - 1;
    IF FOUND THEN
      v_streak := COALESCE(v_streak, 0) + 1;
    ELSE
      v_streak := 1;
    END IF;
    v_streak_bonus := LEAST(10, v_streak * 2);
  ELSE
    SELECT COALESCE(NULLIF(ds.current_streak, 0), 1) INTO v_streak
    FROM public.daily_score_summaries ds
    WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
      AND ds.score_date = p_activity_date;
  END IF;

  -- XP is independent from family points and has its own daily ceiling.
  v_xp := LEAST(v_xp, GREATEST(0, 300 - v_existing_xp - v_streak_bonus));
  v_streak_bonus := LEAST(v_streak_bonus, GREATEST(0, 300 - v_existing_xp - v_xp));

  INSERT INTO public.activity_events
    (family_id, user_id, activity_key, activity_date, points, xp_points, idempotency_key)
  VALUES
    (p_family_id, v_user_id, p_activity_key, p_activity_date, v_points, v_xp, p_idempotency_key)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NOT NULL THEN
    INSERT INTO public.daily_score_summaries
      (family_id, user_id, score_date, points_total, xp_total, current_streak, streak_bonus)
    VALUES
      (p_family_id, v_user_id, p_activity_date, v_points,
       v_xp + v_streak_bonus, v_streak, v_streak_bonus)
    ON CONFLICT (family_id, user_id, score_date)
    DO UPDATE SET
      points_total = public.daily_score_summaries.points_total + EXCLUDED.points_total,
      xp_total = public.daily_score_summaries.xp_total + EXCLUDED.xp_total,
      current_streak = GREATEST(public.daily_score_summaries.current_streak, EXCLUDED.current_streak),
      streak_bonus = public.daily_score_summaries.streak_bonus + EXCLUDED.streak_bonus,
      updated_at = now();
  END IF;

  SELECT COALESCE(ds.points_total, 0) INTO v_total
  FROM public.daily_score_summaries ds
  WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
    AND ds.score_date = p_activity_date;

  RETURN QUERY SELECT v_event_id, COALESCE(v_total, 0);
END;
$function$;

-- Expand authenticated column grants; existing RLS policies remain in force.
GRANT SELECT (id, family_id, user_id, activity_key, activity_date, points, xp_points, created_at)
  ON public.activity_events TO authenticated;
GRANT SELECT (family_id, user_id, score_date, points_total, xp_total, current_streak, streak_bonus, updated_at)
  ON public.daily_score_summaries TO authenticated;
 THEN
    v_points := 5;
    v_xp := 15;
  ELSIF p_activity_key IN ('quiz-quran','quiz-seerah','quiz-azkar','quiz-all')
        AND p_points BETWEEN 0 AND 10 AND p_points % 2 = 0 THEN
    v_points := p_points;
    v_xp := round(p_points * CASE p_activity_key
      WHEN 'quiz-quran' THEN 1.20
      WHEN 'quiz-seerah' THEN 1.10
      WHEN 'quiz-azkar' THEN 1.00
      ELSE 1.25
    END)::integer + CASE WHEN p_points = 10 THEN 3 ELSE 0 END;
  ELSE
    RAISE EXCEPTION 'activity_type_or_points_invalid' USING ERRCODE = '22023';
  END IF;

  -- One lock per member/family/local day serializes caps, streaks and repeat calculations.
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

  -- Quran repeat rewards diminish and are capped across all ayahs for the local day.
  IF p_activity_key LIKE 'quran-ayah-repeat-%' THEN
    SELECT count(*) INTO v_repeat_count
    FROM public.activity_events ae
    WHERE ae.family_id = p_family_id AND ae.user_id = v_user_id
      AND ae.activity_date = p_activity_date
      AND ae.activity_key LIKE 'quran-ayah-repeat-%';
    IF v_repeat_count >= 100 THEN
      v_points := 0;
      v_xp := 0;
    ELSE
      SELECT count(*) INTO v_repeat_count
      FROM public.activity_events ae
      WHERE ae.family_id = p_family_id AND ae.user_id = v_user_id
        AND ae.activity_date = p_activity_date
        AND ae.activity_key = p_activity_key;
      v_points := CASE WHEN v_repeat_count < 3 THEN 1 ELSE 0 END;
      v_xp := CASE WHEN v_repeat_count < 10 THEN 2 ELSE 0 END;
    END IF;
  END IF;

  IF p_activity_key LIKE 'azkar-%' THEN
    SELECT count(*) INTO v_azkar_count
    FROM public.activity_events ae
    WHERE ae.family_id = p_family_id AND ae.user_id = v_user_id
      AND ae.activity_date = p_activity_date AND ae.activity_key LIKE 'azkar-%';
    IF v_azkar_count >= 30 THEN
      RAISE EXCEPTION 'daily_azkar_activity_limit_reached' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT ds.points_total, ds.xp_total INTO v_total, v_existing_xp
  FROM public.daily_score_summaries ds
  WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
    AND ds.score_date = p_activity_date
  FOR UPDATE;
  v_day_exists := FOUND;
  v_total := COALESCE(v_total, 0);
  v_existing_xp := COALESCE(v_existing_xp, 0);

  IF v_total + v_points > 150 THEN
    RAISE EXCEPTION 'daily_points_limit_reached' USING ERRCODE = '22023';
  END IF;

  -- Award one streak bonus per active day, capped at 10 XP.
  IF NOT v_day_exists THEN
    SELECT ds.current_streak INTO v_streak
    FROM public.daily_score_summaries ds
    WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
      AND ds.score_date = p_activity_date - 1;
    IF FOUND THEN
      v_streak := COALESCE(v_streak, 0) + 1;
    ELSE
      v_streak := 1;
    END IF;
    v_streak_bonus := LEAST(10, v_streak * 2);
  ELSE
    SELECT COALESCE(NULLIF(ds.current_streak, 0), 1) INTO v_streak
    FROM public.daily_score_summaries ds
    WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
      AND ds.score_date = p_activity_date;
  END IF;

  -- XP is independent from family points and has its own daily ceiling.
  v_xp := LEAST(v_xp, GREATEST(0, 300 - v_existing_xp - v_streak_bonus));
  v_streak_bonus := LEAST(v_streak_bonus, GREATEST(0, 300 - v_existing_xp - v_xp));

  INSERT INTO public.activity_events
    (family_id, user_id, activity_key, activity_date, points, xp_points, idempotency_key)
  VALUES
    (p_family_id, v_user_id, p_activity_key, p_activity_date, v_points, v_xp, p_idempotency_key)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NOT NULL THEN
    INSERT INTO public.daily_score_summaries
      (family_id, user_id, score_date, points_total, xp_total, current_streak, streak_bonus)
    VALUES
      (p_family_id, v_user_id, p_activity_date, v_points,
       v_xp + v_streak_bonus, v_streak, v_streak_bonus)
    ON CONFLICT (family_id, user_id, score_date)
    DO UPDATE SET
      points_total = public.daily_score_summaries.points_total + EXCLUDED.points_total,
      xp_total = public.daily_score_summaries.xp_total + EXCLUDED.xp_total,
      current_streak = GREATEST(public.daily_score_summaries.current_streak, EXCLUDED.current_streak),
      streak_bonus = public.daily_score_summaries.streak_bonus + EXCLUDED.streak_bonus,
      updated_at = now();
  END IF;

  SELECT COALESCE(ds.points_total, 0) INTO v_total
  FROM public.daily_score_summaries ds
  WHERE ds.family_id = p_family_id AND ds.user_id = v_user_id
    AND ds.score_date = p_activity_date;

  RETURN QUERY SELECT v_event_id, COALESCE(v_total, 0);
END;
$function$;

-- Expand authenticated column grants; existing RLS policies remain in force.
GRANT SELECT (id, family_id, user_id, activity_key, activity_date, points, xp_points, created_at)
  ON public.activity_events TO authenticated;
GRANT SELECT (family_id, user_id, score_date, points_total, xp_total, current_streak, streak_bonus, updated_at)
  ON public.daily_score_summaries TO authenticated;
