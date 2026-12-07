
DROP POLICY IF EXISTS entitlement_gate_meetings ON public.meetings;
DROP POLICY IF EXISTS meetings_owner_or_case_manager_read ON public.meetings;
CREATE POLICY meetings_owner_or_case_manager_read
ON public.meetings
FOR SELECT TO authenticated
USING (
  owner_user_id = (SELECT auth.uid())
  OR private.is_school_admin(school_id)
  OR private.is_student_case_manager(student_id)
  OR EXISTS (
    SELECT 1
    FROM public.case_managers cm
    WHERE cm.id = meetings.case_manager_id
      AND cm.school_id = meetings.school_id
      AND cm.user_id = (SELECT auth.uid())
      AND cm.is_active = true
  )
);

-- Enrollment and status history reads use student-level scope, not a module-only
-- grant that would disclose every student's record to any module member.
DROP POLICY IF EXISTS entitlement_gate_student_enrollments_read ON public.student_enrollments;
DROP POLICY IF EXISTS entitlement_gate_student_status_history_read ON public.student_status_history;
