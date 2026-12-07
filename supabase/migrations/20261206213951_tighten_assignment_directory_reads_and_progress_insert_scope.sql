
DROP POLICY IF EXISTS data_entry_assignments_read ON public.data_entry_assignments;
DROP POLICY IF EXISTS data_entry_people_read ON public.data_entry_people;

DROP POLICY IF EXISTS weekly_progress_insert_assigned_student ON public.weekly_progress;
CREATE POLICY weekly_progress_insert_assigned_student
ON public.weekly_progress
FOR INSERT TO authenticated
WITH CHECK (
  entered_by_user_id = (SELECT auth.uid())
  AND private.can_access_progress_student(student_id)
  AND EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = weekly_progress.student_id
      AND s.school_id = weekly_progress.school_id
      AND s.is_active = true
      AND s.case_manager_id = weekly_progress.case_manager_id
  )
  AND (
    private.is_school_admin(school_id)
    OR private.is_student_case_manager(student_id)
    OR private.is_assigned_data_entry(student_id)
  )
);
