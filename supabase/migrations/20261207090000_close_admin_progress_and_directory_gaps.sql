-- ElevatEd security remediation based on the independent review.
-- Requires the multi-district schema and the PR #15 security helpers.
-- Apply only after the canonical bootstrap migration history is restored and
-- this migration has been tested against a clean staging database.

-- 1. Remove the direct INSERT path. Staff progress entry must go through the
-- validated SECURITY DEFINER RPC, which derives school/case-manager/staff IDs.
DROP POLICY IF EXISTS weekly_progress_insert_assigned_student ON public.weekly_progress;
REVOKE INSERT ON TABLE public.weekly_progress FROM PUBLIC, anon, authenticated;
-- Column-level grants survive a table-level REVOKE, so explicitly remove the
-- per-column INSERT grants present on the existing Weatherford schema.
REVOKE INSERT (
  accommodations_used,
  case_manager_id,
  class_id,
  created_at,
  entered_by_id,
  entered_by_user_id,
  goal_id,
  id,
  progress_notes,
  review_date,
  school_id,
  student_id
) ON TABLE public.weekly_progress FROM PUBLIC, anon, authenticated;

-- Keep progress identity and attribution fields immutable through the Data API.
-- Case managers/admins may correct narrative evidence, supports, dates, or the
-- linked goal, but cannot reassign the student, campus, case manager, or author.
REVOKE UPDATE ON TABLE public.weekly_progress FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (
  accommodations_used,
  case_manager_id,
  class_id,
  created_at,
  entered_by_id,
  entered_by_user_id,
  goal_id,
  id,
  progress_notes,
  review_date,
  school_id,
  student_id
) ON TABLE public.weekly_progress FROM PUBLIC, anon, authenticated;
GRANT UPDATE (
  goal_id,
  progress_notes,
  accommodations_used,
  review_date
) ON TABLE public.weekly_progress TO authenticated;

-- Progress records are append-only for data-entry staff. Only a current
-- school admin or the student's current case manager may correct a record.
DROP POLICY IF EXISTS weekly_progress_update_own_or_case_manager ON public.weekly_progress;
DROP POLICY IF EXISTS weekly_progress_update_admin_or_case_manager ON public.weekly_progress;
CREATE POLICY weekly_progress_update_admin_or_case_manager
ON public.weekly_progress
FOR UPDATE TO authenticated
USING (
  private.is_school_admin(school_id)
  OR private.is_student_case_manager(student_id)
)
WITH CHECK (
  (private.is_school_admin(school_id) OR private.is_student_case_manager(student_id))
  AND EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = weekly_progress.student_id
      AND s.school_id = weekly_progress.school_id
      AND s.case_manager_id = weekly_progress.case_manager_id
  )
  AND (
    weekly_progress.goal_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.goals g
      WHERE g.id = weekly_progress.goal_id
        AND g.student_id = weekly_progress.student_id
        AND g.school_id = weekly_progress.school_id
    )
  )
);

-- 2. Limit broad directory access. Scheduling/student-management/course
-- planning modules may need a campus-wide minimal directory. Case-management
-- and data-entry module access alone must not reveal every student's name.
CREATE OR REPLACE FUNCTION private.get_scheduling_student_directory()
RETURNS TABLE(id uuid, school_id uuid, name text, grade_level text, is_active boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT s.id, s.school_id, s.name, s.grade_level, s.is_active
  FROM public.students s
  WHERE private.is_student_portal_self(s.id)
    OR private.is_platform_admin()
    OR private.is_school_admin(s.school_id)
    OR private.has_school_access(s.school_id, 'scheduling')
    OR private.has_school_access(s.school_id, 'student_management')
    OR private.has_school_access(s.school_id, 'course_planning')
    OR private.has_school_access(s.school_id, 'graduation_tracking')
    OR private.has_school_access(s.school_id, 'inclusion')
    OR (
      private.has_school_access(s.school_id, 'case_management')
      AND private.is_student_case_manager(s.id)
    )
    OR (
      (
        private.has_school_access(s.school_id, 'student_data')
        OR private.has_school_access(s.school_id, 'data_entry')
      )
      AND (
        private.is_student_case_manager(s.id)
        OR private.is_assigned_data_entry(s.id)
      )
    );
$function$;

-- 3. A meeting's original creator must not retain access after their
-- assignment/membership is removed. Current school admins and the student's
-- current case manager retain access.
DROP POLICY IF EXISTS meetings_owner_or_case_manager_read ON public.meetings;
CREATE POLICY meetings_owner_or_case_manager_read
ON public.meetings
FOR SELECT TO authenticated
USING (
  private.is_school_admin(school_id)
  OR (
    student_id IS NOT NULL
    AND private.is_student_case_manager(student_id)
    AND EXISTS (
      SELECT 1
      FROM public.students s
      WHERE s.id = meetings.student_id
        AND s.school_id = meetings.school_id
    )
  )
  OR (
    student_id IS NULL
    AND case_manager_id IS NOT NULL
    AND private.can_manage_meeting(school_id, NULL, case_manager_id)
  )
);

-- Former owners must not retain update/delete rights after reassignment.
-- The current case manager can manage the student's meeting history even if
-- the row records a prior case_manager_id; unassigned meetings stay tied to
-- their active case-manager record. School admins retain full control.
DROP POLICY IF EXISTS meetings_owner_delete ON public.meetings;
CREATE POLICY meetings_owner_delete
ON public.meetings
FOR DELETE TO authenticated
USING (
  private.is_school_admin(school_id)
  OR (
    student_id IS NOT NULL
    AND private.is_student_case_manager(student_id)
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = meetings.student_id AND s.school_id = meetings.school_id
    )
  )
  OR (
    student_id IS NULL
    AND case_manager_id IS NOT NULL
    AND private.can_manage_meeting(school_id, NULL, case_manager_id)
  )
);

DROP POLICY IF EXISTS meetings_owner_update ON public.meetings;
CREATE POLICY meetings_owner_update
ON public.meetings
FOR UPDATE TO authenticated
USING (
  private.is_school_admin(school_id)
  OR (
    student_id IS NOT NULL
    AND private.is_student_case_manager(student_id)
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = meetings.student_id AND s.school_id = meetings.school_id
    )
  )
  OR (
    student_id IS NULL
    AND case_manager_id IS NOT NULL
    AND private.can_manage_meeting(school_id, NULL, case_manager_id)
  )
)
WITH CHECK (
  private.is_school_admin(school_id)
  OR (
    student_id IS NOT NULL
    AND private.is_student_case_manager(student_id)
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = meetings.student_id AND s.school_id = meetings.school_id
    )
  )
  OR (
    student_id IS NULL
    AND case_manager_id IS NOT NULL
    AND private.can_manage_meeting(school_id, NULL, case_manager_id)
  )
);

-- 4. Student-facing requests/progress require the student_portal entitlement,
-- while staff still need their respective module entitlement. The previous
-- student_module values incorrectly reused staff module keys.
DROP POLICY IF EXISTS entitlement_gate_student_course_requests ON public.student_course_requests;
CREATE POLICY entitlement_gate_student_course_requests
ON public.student_course_requests
AS RESTRICTIVE
FOR ALL TO authenticated
USING (
  private.has_school_module_access_any(
    school_id,
    ARRAY['course_planning']::text[],
    'student_portal'
  )
)
WITH CHECK (
  private.has_school_module_access_any(
    school_id,
    ARRAY['course_planning']::text[],
    'student_portal'
  )
);

DROP POLICY IF EXISTS entitlement_gate_student_course_request_items ON public.student_course_request_items;
CREATE POLICY entitlement_gate_student_course_request_items
ON public.student_course_request_items
AS RESTRICTIVE
FOR ALL TO authenticated
USING (
  private.has_school_module_access_any(
    school_id,
    ARRAY['course_planning']::text[],
    'student_portal'
  )
)
WITH CHECK (
  private.has_school_module_access_any(
    school_id,
    ARRAY['course_planning']::text[],
    'student_portal'
  )
);

DROP POLICY IF EXISTS entitlement_gate_student_graduation_progress ON public.student_graduation_progress;
CREATE POLICY entitlement_gate_student_graduation_progress
ON public.student_graduation_progress
AS RESTRICTIVE
FOR ALL TO authenticated
USING (
  private.has_school_module_access_any(
    school_id,
    ARRAY['graduation_tracking']::text[],
    'student_portal'
  )
)
WITH CHECK (
  private.has_school_module_access_any(
    school_id,
    ARRAY['graduation_tracking']::text[],
    'student_portal'
  )
);


-- Extend the student_portal entitlement to the read-only catalog and
-- graduation-plan records that student self-service screens depend on.
DROP POLICY IF EXISTS entitlement_gate_course_offerings ON public.course_offerings;
CREATE POLICY entitlement_gate_course_offerings
ON public.course_offerings
AS RESTRICTIVE
FOR ALL TO authenticated
USING (
  private.has_school_module_access_any(
    school_id,
    ARRAY['scheduling', 'course_planning']::text[],
    'student_portal'
  )
)
WITH CHECK (
  private.has_school_module_access_any(
    school_id,
    ARRAY['scheduling', 'course_planning']::text[]
  )
);

DROP POLICY IF EXISTS entitlement_gate_course_selection_windows ON public.course_selection_windows;
CREATE POLICY entitlement_gate_course_selection_windows
ON public.course_selection_windows
AS RESTRICTIVE
FOR ALL TO authenticated
USING (
  private.has_school_module_access_any(
    school_id,
    ARRAY['course_planning']::text[],
    'student_portal'
  )
)
WITH CHECK (
  private.has_school_module_access_any(
    school_id,
    ARRAY['course_planning']::text[]
  )
);

DROP POLICY IF EXISTS entitlement_gate_graduation_plans ON public.graduation_plans;
CREATE POLICY entitlement_gate_graduation_plans
ON public.graduation_plans
AS RESTRICTIVE
FOR ALL TO authenticated
USING (
  private.has_school_module_access_any(
    school_id,
    ARRAY['graduation_tracking', 'course_planning']::text[],
    'student_portal'
  )
)
WITH CHECK (
  private.has_school_module_access_any(
    school_id,
    ARRAY['graduation_tracking', 'course_planning']::text[]
  )
);

DROP POLICY IF EXISTS entitlement_gate_graduation_requirements ON public.graduation_requirements;
CREATE POLICY entitlement_gate_graduation_requirements
ON public.graduation_requirements
AS RESTRICTIVE
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.graduation_plans gp
    WHERE gp.id = graduation_requirements.graduation_plan_id
      AND private.has_school_module_access_any(
        gp.school_id,
        ARRAY['graduation_tracking']::text[],
        'student_portal'
      )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.graduation_plans gp
    WHERE gp.id = graduation_requirements.graduation_plan_id
      AND private.has_school_module_access_any(
        gp.school_id,
        ARRAY['graduation_tracking']::text[]
      )
  )
);

-- 5. Keep private schema usage for authenticated RLS evaluation, but revoke
-- blanket function execution. Only helpers referenced directly by RLS
-- policies remain callable by authenticated clients.
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.can_access_progress_student(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_access_student(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_manage_data_entry_assignment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_manage_meeting(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_district_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_school_access(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_school_module_access_any(uuid, text[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_assigned_data_entry(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_district_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_school_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_student_case_manager(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_student_in_school(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_student_portal_self(uuid) TO authenticated;

-- Public RPC wrappers run as their trusted owner so clients do not need direct
-- EXECUTE permission on implementation functions in the private schema.
CREATE OR REPLACE FUNCTION public.claim_student_account()
RETURNS TABLE(student_id uuid, school_id uuid, student_name text)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT * FROM private.claim_student_account_impl();
$function$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT private.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.user_memberships m
      WHERE m.user_id = (SELECT auth.uid())
        AND m.is_active = true
        AND m.role IN ('district_admin', 'school_admin')
    );
$function$;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT private.is_platform_admin();
$function$;

CREATE OR REPLACE FUNCTION public.set_data_entry_assignment_release(
  p_assignment_id uuid,
  p_release boolean
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT private.set_data_entry_assignment_release(p_assignment_id, p_release);
$function$;

CREATE OR REPLACE FUNCTION public.submit_student_course_request(p_request_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT private.submit_student_course_request_impl(p_request_id);
$function$;

CREATE OR REPLACE FUNCTION public.submit_weekly_progress(
  p_student_id uuid,
  p_progress_notes text,
  p_accommodations_used text DEFAULT NULL,
  p_review_date date DEFAULT CURRENT_DATE,
  p_goal_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT private.submit_weekly_progress(
    p_student_id,
    p_progress_notes,
    p_accommodations_used,
    p_review_date,
    p_goal_id
  );
$function$;

CREATE OR REPLACE FUNCTION public.submit_weekly_progress_batch(
  p_entries jsonb,
  p_review_date date DEFAULT CURRENT_DATE
)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT private.submit_weekly_progress_batch(p_entries, p_review_date);
$function$;

REVOKE EXECUTE ON FUNCTION public.claim_student_account() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_platform_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_data_entry_assignment_release(uuid, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.submit_student_course_request(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.submit_weekly_progress(uuid, text, text, date, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.submit_weekly_progress_batch(jsonb, date) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.claim_student_account() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_data_entry_assignment_release(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_student_course_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_weekly_progress(uuid, text, text, date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_weekly_progress_batch(jsonb, date) TO authenticated;
