
CREATE OR REPLACE FUNCTION private.can_manage_data_entry_assignment(p_assignment_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.data_entry_assignments a
    JOIN public.schools sch ON sch.id = a.school_id AND sch.is_active = true
    LEFT JOIN public.students s ON s.id = a.student_id AND s.school_id = a.school_id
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
          WHERE cm.id = CASE WHEN a.student_id IS NOT NULL THEN s.case_manager_id ELSE a.case_manager_id END
            AND cm.school_id = a.school_id
            AND cm.is_active = true
            AND cm.user_id = (SELECT auth.uid())
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION private.is_assigned_data_entry(p_student_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    JOIN public.schools sch ON sch.id = s.school_id
    JOIN public.data_entry_assignments a
      ON a.school_id = s.school_id
     AND a.is_active = true
     AND a.is_released = true
     AND (
       (a.student_id = s.id AND (a.case_manager_id IS NULL OR a.case_manager_id = s.case_manager_id))
       OR (a.student_id IS NULL AND a.case_manager_id = s.case_manager_id)
     )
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
    WHERE s.id = p_student_id AND s.is_active = true
  );
$function$;
