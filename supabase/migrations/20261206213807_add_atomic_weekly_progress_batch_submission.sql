
CREATE OR REPLACE FUNCTION private.submit_weekly_progress_batch(
  p_entries jsonb,
  p_review_date date DEFAULT CURRENT_DATE
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_entry jsonb;
  v_count integer := 0;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_entries) <> 'array'
     OR jsonb_array_length(p_entries) < 1
     OR jsonb_array_length(p_entries) > 100 THEN
    RAISE EXCEPTION 'Submit between 1 and 100 progress entries at a time'
      USING ERRCODE = '22023';
  END IF;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries)
  LOOP
    PERFORM private.submit_weekly_progress(
      (v_entry->>'student_id')::uuid,
      v_entry->>'progress_notes',
      v_entry->>'accommodations_used',
      p_review_date,
      NULL
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION private.submit_weekly_progress_batch(jsonb, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.submit_weekly_progress_batch(jsonb, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_weekly_progress_batch(
  p_entries jsonb,
  p_review_date date DEFAULT CURRENT_DATE
)
RETURNS integer
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.submit_weekly_progress_batch(p_entries, p_review_date);
$function$;

REVOKE ALL ON FUNCTION public.submit_weekly_progress_batch(jsonb, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_weekly_progress_batch(jsonb, date) TO authenticated;
