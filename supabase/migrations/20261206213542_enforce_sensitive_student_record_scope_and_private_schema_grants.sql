
CREATE OR REPLACE FUNCTION private.can_access_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT private.is_platform_admin()
    OR private.is_student_self(p_student_id)
    OR EXISTS (
      SELECT 1
      FROM public.students s
      WHERE s.id = p_student_id
        AND (
          private.is_school_admin(s.school_id)
          OR private.is_student_case_manager(s.id)
          OR private.is_assigned_data_entry(s.id)
        )
    );
$function$;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO authenticated;
REVOKE USAGE ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA private
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
