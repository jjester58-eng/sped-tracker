
CREATE OR REPLACE FUNCTION private.can_manage_meeting(
  p_school_id uuid,
  p_student_id uuid,
  p_case_manager_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT
    (
      p_student_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.students s
        WHERE s.id = p_student_id
          AND s.school_id = p_school_id
          AND (p_case_manager_id IS NULL OR p_case_manager_id = s.case_manager_id)
      )
    )
    AND (
      p_case_manager_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.case_managers cm
        WHERE cm.id = p_case_manager_id
          AND cm.school_id = p_school_id
          AND cm.is_active = true
      )
    )
    AND (
      private.is_school_admin(p_school_id)
      OR (
        private.has_school_access(p_school_id, 'case_management')
        AND (
          (
            p_student_id IS NOT NULL
            AND private.is_student_case_manager(p_student_id)
          )
          OR (
            p_student_id IS NULL
            AND (
              p_case_manager_id IS NULL
              OR EXISTS (
                SELECT 1 FROM public.case_managers cm
                WHERE cm.id = p_case_manager_id
                  AND cm.school_id = p_school_id
                  AND cm.user_id = (SELECT auth.uid())
                  AND cm.is_active = true
              )
            )
          )
        )
      )
    );
$function$;
