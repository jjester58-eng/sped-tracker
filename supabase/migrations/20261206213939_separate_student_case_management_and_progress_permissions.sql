
-- Separate student directory/case-management access from released progress access.
CREATE OR REPLACE FUNCTION private.can_access_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT private.is_platform_admin()
    OR private.is_student_self(p_student_id)
    OR EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = p_student_id
        AND (
          private.is_school_admin(s.school_id)
          OR private.is_student_case_manager(s.id)
        )
    );
$function$;

CREATE OR REPLACE FUNCTION private.can_access_progress_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT private.is_platform_admin()
    OR private.is_student_self(p_student_id)
    OR EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = p_student_id
        AND (
          private.is_school_admin(s.school_id)
          OR private.is_student_case_manager(s.id)
          OR private.is_assigned_data_entry(s.id)
        )
    );
$function$;
REVOKE ALL ON FUNCTION private.can_access_progress_student(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_access_progress_student(uuid) TO authenticated;

-- IEP goals are for the assigned case manager, student (if portal enabled), and admins.
-- Data-entry staff do not receive direct IEP goal access.
DROP POLICY IF EXISTS entitlement_gate_goals_read ON public.goals;
DROP POLICY IF EXISTS entitlement_gate_goals_insert ON public.goals;
DROP POLICY IF EXISTS entitlement_gate_goals_update ON public.goals;
DROP POLICY IF EXISTS entitlement_gate_goals_delete ON public.goals;

-- Progress notes are visible to case managers/admins and only released staff.
DROP POLICY IF EXISTS entitlement_gate_weekly_progress ON public.weekly_progress;
DROP POLICY IF EXISTS weekly_progress_read_scoped ON public.weekly_progress;
CREATE POLICY weekly_progress_read_scoped
ON public.weekly_progress
FOR SELECT TO authenticated
USING (private.can_access_progress_student(student_id));

-- Remove data-entry module-only write/read access to assignment and staff-link tables.
DROP POLICY IF EXISTS entitlement_gate_data_entry_assignments ON public.data_entry_assignments;
DROP POLICY IF EXISTS entitlement_gate_data_entry_people ON public.data_entry_people;

-- Case managers may read their own assigned staff links; only admins manage these records.
DROP POLICY IF EXISTS entitlement_gate_case_managers ON public.case_managers;
DROP POLICY IF EXISTS case_managers_admin_write ON public.case_managers;
CREATE POLICY case_managers_admin_write
ON public.case_managers
FOR ALL TO authenticated
USING (private.is_school_admin(school_id))
WITH CHECK (private.is_school_admin(school_id));

-- Student roster records are managed by district/campus administrators only.
DROP POLICY IF EXISTS entitlement_gate_students_insert ON public.students;
DROP POLICY IF EXISTS entitlement_gate_students_update ON public.students;
DROP POLICY IF EXISTS entitlement_gate_students_delete ON public.students;
DROP POLICY IF EXISTS students_case_manager_insert ON public.students;
DROP POLICY IF EXISTS students_case_manager_update ON public.students;

CREATE POLICY students_admin_insert
ON public.students FOR INSERT TO authenticated
WITH CHECK (private.is_school_admin(school_id));

CREATE POLICY students_admin_update
ON public.students FOR UPDATE TO authenticated
USING (private.is_school_admin(school_id))
WITH CHECK (private.is_school_admin(school_id));

-- Existing students_admin_delete policy already restricts deletion to school admins.
