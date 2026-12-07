
CREATE OR REPLACE FUNCTION private.is_student_case_manager(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    JOIN public.case_managers cm
      ON cm.id = s.case_manager_id
     AND cm.school_id = s.school_id
    JOIN public.schools sch
      ON sch.id = s.school_id
    JOIN public.user_memberships m
      ON m.user_id = (SELECT auth.uid())
     AND m.district_id = sch.district_id
     AND (m.school_id = sch.id OR m.school_id IS NULL)
     AND m.is_active = true
     AND m.role = 'case_manager'
     AND (
       'case_management' = ANY(m.enabled_modules)
       OR '*' = ANY(m.enabled_modules)
     )
    WHERE s.id = p_student_id
      AND cm.user_id = (SELECT auth.uid())
      AND cm.is_active = true
      AND s.is_active = true
  );
$function$;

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
    JOIN public.schools sch
      ON sch.id = s.school_id
    JOIN public.data_entry_assignments a
      ON a.school_id = s.school_id
     AND a.is_active = true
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
       'student_data' = ANY(m.enabled_modules)
       OR '*' = ANY(m.enabled_modules)
     )
    WHERE s.id = p_student_id
      AND s.is_active = true
  );
$function$;

CREATE OR REPLACE FUNCTION private.can_access_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT private.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.students s
      WHERE s.id = p_student_id
        AND (
          private.is_school_admin(s.school_id)
          OR private.is_student_case_manager(s.id)
          OR private.is_assigned_data_entry(s.id)
          OR private.has_school_access(s.school_id, 'scheduler')
        )
    );
$function$;
