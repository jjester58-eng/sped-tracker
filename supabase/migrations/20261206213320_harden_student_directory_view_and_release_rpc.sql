
-- Keep the public directory view invoker-secured; the private function performs
-- explicit module authorization and returns only non-sensitive directory fields.
CREATE OR REPLACE FUNCTION private.get_scheduling_student_directory()
RETURNS TABLE (
  id uuid,
  school_id uuid,
  name text,
  grade_level text,
  is_active boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT s.id, s.school_id, s.name, s.grade_level, s.is_active
  FROM public.students s
  WHERE
    private.is_student_self(s.id)
    OR private.has_school_access(s.school_id, 'student_management')
    OR private.has_school_access(s.school_id, 'case_management')
    OR private.has_school_access(s.school_id, 'student_data')
    OR private.has_school_access(s.school_id, 'data_entry')
    OR private.has_school_access(s.school_id, 'scheduling')
    OR private.has_school_access(s.school_id, 'course_planning')
    OR private.has_school_access(s.school_id, 'graduation_tracking')
    OR private.has_school_access(s.school_id, 'inclusion');
$function$;

REVOKE ALL ON FUNCTION private.get_scheduling_student_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_scheduling_student_directory() TO authenticated;

DROP VIEW IF EXISTS public.scheduling_student_directory;
CREATE VIEW public.scheduling_student_directory
WITH (security_invoker = true, security_barrier = true)
AS
SELECT * FROM private.get_scheduling_student_directory();

REVOKE ALL ON public.scheduling_student_directory FROM PUBLIC, anon;
GRANT SELECT ON public.scheduling_student_directory TO authenticated;

-- Keep the PostgREST RPC invoker-secured. Privileged update work is isolated
-- in the non-exposed private schema with an explicit case-manager ownership check.
CREATE OR REPLACE FUNCTION private.set_data_entry_assignment_release(
  p_assignment_id uuid,
  p_release boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT private.can_manage_data_entry_assignment(p_assignment_id) THEN
    RAISE EXCEPTION 'Not authorized to manage this data-entry assignment'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.data_entry_assignments
  SET
    is_released = p_release,
    released_at = CASE WHEN p_release THEN now() ELSE released_at END,
    released_by_user_id = CASE WHEN p_release THEN (SELECT auth.uid()) ELSE released_by_user_id END,
    revoked_at = CASE WHEN p_release THEN NULL ELSE now() END,
    revoked_by_user_id = CASE WHEN p_release THEN NULL ELSE (SELECT auth.uid()) END
  WHERE id = p_assignment_id
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assignment is inactive or no longer available'
      USING ERRCODE = 'P0002';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION private.set_data_entry_assignment_release(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.set_data_entry_assignment_release(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_data_entry_assignment_release(
  p_assignment_id uuid,
  p_release boolean
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.set_data_entry_assignment_release(p_assignment_id, p_release);
$function$;

REVOKE ALL ON FUNCTION public.set_data_entry_assignment_release(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_data_entry_assignment_release(uuid, boolean) TO authenticated;
