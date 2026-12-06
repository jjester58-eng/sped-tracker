-- Least-privilege student directory and case-manager-controlled data-entry release.
ALTER TABLE public.data_entry_assignments
  ADD COLUMN IF NOT EXISTS is_released boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS released_at timestamptz,
  ADD COLUMN IF NOT EXISTS released_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION private.can_manage_data_entry_assignment(p_assignment_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.data_entry_assignments a
    JOIN public.schools sch ON sch.id = a.school_id AND sch.is_active = true
    LEFT JOIN public.students s ON s.id = a.student_id AND s.school_id = a.school_id
    JOIN public.case_managers cm
      ON cm.id = COALESCE(a.case_manager_id, s.case_manager_id)
     AND cm.school_id = a.school_id AND cm.is_active = true
     AND cm.user_id = (SELECT auth.uid())
    JOIN public.user_memberships m
      ON m.user_id = (SELECT auth.uid())
     AND m.district_id = sch.district_id
     AND (m.school_id = sch.id OR m.school_id IS NULL)
     AND m.is_active = true AND m.role = 'case_manager'
     AND ('case_management' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[]))
          OR '*' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[])))
    WHERE a.id = p_assignment_id AND a.is_active = true
  );
$function$;

CREATE OR REPLACE FUNCTION private.is_assigned_data_entry(p_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    JOIN public.schools sch ON sch.id = s.school_id
    JOIN public.data_entry_assignments a
      ON a.school_id = s.school_id AND a.is_active = true AND a.is_released = true
     AND (a.student_id = s.id OR a.case_manager_id = s.case_manager_id)
    JOIN public.data_entry_people d
      ON d.id = a.data_entry_person_id AND d.school_id = s.school_id
     AND d.user_id = (SELECT auth.uid()) AND d.is_active = true
    JOIN public.user_memberships m
      ON m.user_id = (SELECT auth.uid()) AND m.district_id = sch.district_id
     AND (m.school_id = sch.id OR m.school_id IS NULL) AND m.is_active = true
     AND m.role IN ('teacher', 'paraprofessional', 'data_entry')
     AND ('student_data' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[]))
          OR '*' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[])))
    WHERE s.id = p_student_id AND s.is_active = true
  );
$function$;

DROP POLICY IF EXISTS entitlement_gate_students_read ON public.students;
DROP POLICY IF EXISTS data_entry_assignments_case_manager_read ON public.data_entry_assignments;
CREATE POLICY data_entry_assignments_case_manager_read
ON public.data_entry_assignments FOR SELECT TO authenticated
USING (private.can_manage_data_entry_assignment(id));

REVOKE ALL ON FUNCTION private.can_manage_data_entry_assignment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_manage_data_entry_assignment(uuid) TO authenticated;
