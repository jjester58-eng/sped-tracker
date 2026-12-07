
CREATE OR REPLACE FUNCTION private.can_manage_data_entry_assignment(p_assignment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.data_entry_assignments a
    JOIN public.schools sch ON sch.id = a.school_id AND sch.is_active = true
    LEFT JOIN public.students s
      ON s.id = a.student_id
     AND s.school_id = a.school_id
    WHERE a.id = p_assignment_id
      AND a.is_active = true
      AND (
        private.is_platform_admin()
        OR private.is_school_admin(a.school_id)
        OR EXISTS (
          SELECT 1
          FROM public.case_managers cm
          JOIN public.user_memberships m
            ON m.user_id = (SELECT auth.uid())
           AND m.district_id = sch.district_id
           AND (m.school_id = sch.id OR m.school_id IS NULL)
           AND m.is_active = true
           AND m.role = 'case_manager'
           AND ('case_management' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[]))
                OR '*' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[])))
          WHERE cm.id = COALESCE(a.case_manager_id, s.case_manager_id)
            AND cm.school_id = a.school_id
            AND cm.is_active = true
            AND cm.user_id = (SELECT auth.uid())
        )
      )
  );
$function$;
