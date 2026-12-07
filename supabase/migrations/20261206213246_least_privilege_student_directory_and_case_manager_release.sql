
-- Least-privilege student directory and case-manager-controlled data-entry release.
ALTER TABLE public.data_entry_assignments
  ADD COLUMN IF NOT EXISTS is_released boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS released_at timestamptz,
  ADD COLUMN IF NOT EXISTS released_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- Only the assigned case manager (or an administrator through existing policies)
-- can manage the release state of an assignment.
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
    JOIN public.case_managers cm
      ON cm.id = COALESCE(a.case_manager_id, s.case_manager_id)
     AND cm.school_id = a.school_id
     AND cm.is_active = true
     AND cm.user_id = (SELECT auth.uid())
    JOIN public.user_memberships m
      ON m.user_id = (SELECT auth.uid())
     AND m.district_id = sch.district_id
     AND (m.school_id = sch.id OR m.school_id IS NULL)
     AND m.is_active = true
     AND m.role = 'case_manager'
     AND ('case_management' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[]))
          OR '*' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[])))
    WHERE a.id = p_assignment_id
      AND a.is_active = true
  );
$function$;

-- A data-entry assignment is effective only after the case manager releases it.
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
     AND ('student_data' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[]))
          OR '*' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[])))
    WHERE s.id = p_student_id
      AND s.is_active = true
  );
$function$;

-- Expose a minimal student directory to modules that need roster lookup.
-- This view intentionally omits student email, local identifiers, auth linkage,
-- case-manager details, archive metadata, IEP data, and progress data.
DROP VIEW IF EXISTS public.scheduling_student_directory;
CREATE VIEW public.scheduling_student_directory
WITH (security_barrier = true, security_invoker = false)
AS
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

REVOKE ALL ON public.scheduling_student_directory FROM PUBLIC, anon;
GRANT SELECT ON public.scheduling_student_directory TO authenticated;

-- Remove the permissive all-module policy from the underlying student table.
-- The scoped base-table policy remains for case managers, assigned data-entry
-- staff, school administrators, platform administrators, and student self-access.
DROP POLICY IF EXISTS entitlement_gate_students_read ON public.students;

-- Case managers may see only assignment rows they are authorized to release.
DROP POLICY IF EXISTS data_entry_assignments_case_manager_read ON public.data_entry_assignments;
CREATE POLICY data_entry_assignments_case_manager_read
ON public.data_entry_assignments
FOR SELECT
TO authenticated
USING (private.can_manage_data_entry_assignment(id));

-- This RPC is the only case-manager path for changing release state.
CREATE OR REPLACE FUNCTION public.set_data_entry_assignment_release(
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

REVOKE ALL ON FUNCTION public.set_data_entry_assignment_release(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_data_entry_assignment_release(uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION private.can_manage_data_entry_assignment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_manage_data_entry_assignment(uuid) TO authenticated;
