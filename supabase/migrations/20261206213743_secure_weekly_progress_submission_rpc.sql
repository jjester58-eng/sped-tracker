
-- Align assignment authorization with the district's data_entry module as well
-- as the legacy student_data module.
CREATE OR REPLACE FUNCTION private.is_assigned_data_entry(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    JOIN public.schools sch ON sch.id = s.school_id
    JOIN public.data_entry_assignments a
      ON a.school_id = s.school_id
     AND a.is_active = true
     AND a.is_released = true
     AND (a.student_id = s.id OR a.case_manager_id = s.case_manager_id)
    JOIN public.data_entry_people d
      ON d.id = a.data_entry_person_id
     AND d.school_id = s.school_id
     AND d.user_id = (SELECT auth.uid())
     AND d.is_active = true
    JOIN public.user_memberships m
      ON m.user_id = (SELECT auth.uid())
     AND m.district_id = sch.district_id
     AND (m.school_id = sch.id OR m.school_id IS NULL)
     AND m.is_active = true
     AND m.role IN ('teacher', 'paraprofessional', 'data_entry')
     AND (
       'student_data' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[]))
       OR 'data_entry' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[]))
       OR '*' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[]))
     )
    WHERE s.id = p_student_id
      AND s.is_active = true
  );
$function$;

CREATE OR REPLACE FUNCTION private.submit_weekly_progress(
  p_student_id uuid,
  p_progress_notes text,
  p_accommodations_used text DEFAULT NULL,
  p_review_date date DEFAULT CURRENT_DATE,
  p_goal_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_school_id uuid;
  v_case_manager_id uuid;
  v_entry_person_id uuid;
  v_progress_id uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_progress_notes IS NULL OR length(btrim(p_progress_notes)) = 0 THEN
    RAISE EXCEPTION 'Progress notes are required' USING ERRCODE = '22023';
  END IF;

  SELECT s.school_id, s.case_manager_id
    INTO v_school_id, v_case_manager_id
  FROM public.students s
  WHERE s.id = p_student_id
    AND s.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student is inactive or unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF v_case_manager_id IS NULL THEN
    RAISE EXCEPTION 'Student must have an assigned case manager before progress can be entered'
      USING ERRCODE = '23502';
  END IF;

  IF NOT (
    private.is_platform_admin()
    OR private.is_school_admin(v_school_id)
    OR private.is_student_case_manager(p_student_id)
    OR private.is_assigned_data_entry(p_student_id)
  ) THEN
    RAISE EXCEPTION 'You are not authorized to enter progress for this student'
      USING ERRCODE = '42501';
  END IF;

  IF p_goal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.goals g
    WHERE g.id = p_goal_id
      AND g.student_id = p_student_id
      AND g.school_id = v_school_id
  ) THEN
    RAISE EXCEPTION 'The selected goal does not belong to this student'
      USING ERRCODE = '23503';
  END IF;

  SELECT d.id INTO v_entry_person_id
  FROM public.data_entry_people d
  WHERE d.school_id = v_school_id
    AND d.user_id = (SELECT auth.uid())
    AND d.is_active = true
  ORDER BY d.created_at
  LIMIT 1;

  IF private.is_assigned_data_entry(p_student_id) AND v_entry_person_id IS NULL THEN
    RAISE EXCEPTION 'Your staff data-entry profile is not linked to this school'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.weekly_progress (
    school_id,
    student_id,
    case_manager_id,
    entered_by_id,
    entered_by_user_id,
    goal_id,
    progress_notes,
    accommodations_used,
    review_date,
    created_at
  )
  VALUES (
    v_school_id,
    p_student_id,
    v_case_manager_id,
    v_entry_person_id,
    (SELECT auth.uid()),
    p_goal_id,
    p_progress_notes,
    NULLIF(btrim(p_accommodations_used), ''),
    p_review_date,
    now()
  )
  RETURNING id INTO v_progress_id;

  RETURN v_progress_id;
END;
$function$;

REVOKE ALL ON FUNCTION private.submit_weekly_progress(uuid, text, text, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.submit_weekly_progress(uuid, text, text, date, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_weekly_progress(
  p_student_id uuid,
  p_progress_notes text,
  p_accommodations_used text DEFAULT NULL,
  p_review_date date DEFAULT CURRENT_DATE,
  p_goal_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.submit_weekly_progress(
    p_student_id,
    p_progress_notes,
    p_accommodations_used,
    p_review_date,
    p_goal_id
  );
$function$;

REVOKE ALL ON FUNCTION public.submit_weekly_progress(uuid, text, text, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_weekly_progress(uuid, text, text, date, uuid) TO authenticated;
