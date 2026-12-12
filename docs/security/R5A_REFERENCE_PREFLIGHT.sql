-- R5A reference preflight (R4-01 / R4-02). READ-ONLY.
--
-- Run BEFORE applying
--   20261212160000_r4_01_bind_graduation_requirements_to_plan_campus.sql
--   20261212161000_r4_02_bind_tenant_references_to_campus.sql
-- to any hosted project. Every statement is a SELECT inside a READ ONLY
-- transaction that is rolled back. It changes nothing.
--
-- Run it with psql so that one failing statement stops the script instead of
-- silently skipping the rest:
--   psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f docs/security/R5A_REFERENCE_PREFLIGHT.sql
--
-- How to read the output
--   Section 1 lists every row that would violate a new composite key. Each row
--   is classified:
--     CROSS-DISTRICT  the record points at another district's object.
--     CROSS-CAMPUS    the record points at another campus in the same district.
--   Any row here makes the R4-02 migration abort (by design). Decide what each
--   row should be with the owning campus, and fix it deliberately; the
--   migration will not rewrite or delete it for you.
--   Section 2 must return zero rows for R4-01 to apply.
--   Section 3 lists name collisions with objects these migrations create. It
--   must return zero rows.
--   Section 4 shows the current single-column references that R4-02 binds, so
--   drift in production (an extra or missing key) is visible.

BEGIN TRANSACTION READ ONLY;

-- 1. Existing cross-tenant references (would block R4-02) --------------------
WITH refs AS (
  SELECT 'classes.class_period_id' AS reference, c.id AS row_id, c.school_id AS row_school, p.school_id AS ref_school FROM public.classes c JOIN public.class_periods p ON p.id = c.class_period_id
  UNION ALL SELECT 'data_entry_assignments.class_id', c.id, c.school_id, p.school_id FROM public.data_entry_assignments c JOIN public.classes p ON p.id = c.class_id
  UNION ALL SELECT 'goals.class_id', c.id, c.school_id, p.school_id FROM public.goals c JOIN public.classes p ON p.id = c.class_id
  UNION ALL SELECT 'weekly_progress.goal_id', c.id, c.school_id, p.school_id FROM public.weekly_progress c JOIN public.goals p ON p.id = c.goal_id
  UNION ALL SELECT 'weekly_progress.class_id', c.id, c.school_id, p.school_id FROM public.weekly_progress c JOIN public.classes p ON p.id = c.class_id
  UNION ALL SELECT 'weekly_progress.entered_by_id', c.id, c.school_id, p.school_id FROM public.weekly_progress c JOIN public.data_entry_people p ON p.id = c.entered_by_id
  UNION ALL SELECT 'master_schedule_entries.teacher_id', c.id, c.school_id, p.school_id FROM public.master_schedule_entries c JOIN public.teachers p ON p.id = c.teacher_id
  UNION ALL SELECT 'master_schedule_entries.class_period_id', c.id, c.school_id, p.school_id FROM public.master_schedule_entries c JOIN public.class_periods p ON p.id = c.class_period_id
  UNION ALL SELECT 'inclusion_assignments.schedule_entry_id', c.id, c.school_id, p.school_id FROM public.inclusion_assignments c JOIN public.master_schedule_entries p ON p.id = c.schedule_entry_id
  UNION ALL SELECT 'inclusion_assignments.inclusion_teacher_id', c.id, c.school_id, p.school_id FROM public.inclusion_assignments c JOIN public.teachers p ON p.id = c.inclusion_teacher_id
  UNION ALL SELECT 'inclusion_assignments.class_period_id', c.id, c.school_id, p.school_id FROM public.inclusion_assignments c JOIN public.class_periods p ON p.id = c.class_period_id
  UNION ALL SELECT 'student_schedule_entries.class_period_id', c.id, c.school_id, p.school_id FROM public.student_schedule_entries c JOIN public.class_periods p ON p.id = c.class_period_id
  UNION ALL SELECT 'student_schedule_entries.course_offering_id', c.id, c.school_id, p.school_id FROM public.student_schedule_entries c JOIN public.course_offerings p ON p.id = c.course_offering_id
  UNION ALL SELECT 'student_schedule_entries.master_schedule_entry_id', c.id, c.school_id, p.school_id FROM public.student_schedule_entries c JOIN public.master_schedule_entries p ON p.id = c.master_schedule_entry_id
  UNION ALL SELECT 'student_schedule_entries.teacher_id', c.id, c.school_id, p.school_id FROM public.student_schedule_entries c JOIN public.teachers p ON p.id = c.teacher_id
  UNION ALL SELECT 'student_course_requests.window_id', c.id, c.school_id, p.school_id FROM public.student_course_requests c JOIN public.course_selection_windows p ON p.id = c.window_id
  UNION ALL SELECT 'student_course_request_items.request_id', c.id, c.school_id, p.school_id FROM public.student_course_request_items c JOIN public.student_course_requests p ON p.id = c.request_id
  UNION ALL SELECT 'student_course_request_items.course_offering_id', c.id, c.school_id, p.school_id FROM public.student_course_request_items c JOIN public.course_offerings p ON p.id = c.course_offering_id
  UNION ALL SELECT 'student_graduation_progress.graduation_plan_id', c.id, c.school_id, p.school_id FROM public.student_graduation_progress c JOIN public.graduation_plans p ON p.id = c.graduation_plan_id
  UNION ALL SELECT 'student_course_history.repeat_of', c.id, c.school_id, p.school_id FROM public.student_course_history c JOIN public.student_course_history p ON p.id = c.repeat_of
  UNION ALL SELECT 'student_enrollments.reentry_of', c.id, c.school_id, p.school_id FROM public.student_enrollments c JOIN public.student_enrollments p ON p.id = c.reentry_of
  UNION ALL SELECT 'district_invitations.membership_id (campus)', c.id, c.school_id, p.school_id FROM public.district_invitations c JOIN public.user_memberships p ON p.id = c.membership_id WHERE c.school_id IS NOT NULL
)
SELECT 'BLOCKER' AS severity,
       r.reference,
       r.row_id,
       CASE WHEN rs.district_id IS DISTINCT FROM fs.district_id THEN 'CROSS-DISTRICT' ELSE 'CROSS-CAMPUS' END AS kind,
       r.row_school, r.ref_school
  FROM refs r
  LEFT JOIN public.schools rs ON rs.id = r.row_school
  LEFT JOIN public.schools fs ON fs.id = r.ref_school
 WHERE r.ref_school IS DISTINCT FROM r.row_school
UNION ALL
-- District-level references.
SELECT 'BLOCKER', 'district_ai_usage.school_id', u.id, 'CROSS-DISTRICT', u.school_id, s.id
  FROM public.district_ai_usage u JOIN public.schools s ON s.id = u.school_id
 WHERE s.district_id <> u.district_id
UNION ALL
SELECT 'BLOCKER', 'district_invitations.membership_id (district)', i.id, 'CROSS-DISTRICT', i.school_id, m.school_id
  FROM public.district_invitations i JOIN public.user_memberships m ON m.id = i.membership_id
 WHERE m.district_id <> i.district_id
ORDER BY 2, 4, 3;

-- 2. Graduation requirements whose plan cannot be resolved (would block R4-01)
SELECT 'BLOCKER' AS severity, 'graduation_requirements.graduation_plan_id unresolved' AS reference, r.id AS row_id
  FROM public.graduation_requirements r
  LEFT JOIN public.graduation_plans p ON p.id = r.graduation_plan_id
 WHERE p.id IS NULL;

-- 3. Name collisions with objects these migrations create --------------------
SELECT 'BLOCKER' AS severity, 'name already exists' AS issue, conrelid::regclass::text AS on_table, conname AS name
  FROM pg_catalog.pg_constraint
 WHERE connamespace = 'public'::regnamespace
   AND conname IN (
     'graduation_plans_id_school_id_key', 'graduation_requirements_plan_school_fkey',
     'class_periods_id_school_id_key', 'classes_id_school_id_key', 'teachers_id_school_id_key',
     'goals_id_school_id_key', 'master_schedule_entries_id_school_id_key', 'course_offerings_id_school_id_key',
     'course_selection_windows_id_school_id_key', 'student_course_history_id_school_id_key',
     'student_enrollments_id_school_id_key', 'user_memberships_id_district_id_key', 'user_memberships_id_school_id_key',
     'classes_class_period_school_fkey', 'data_entry_assignments_class_school_fkey', 'goals_class_school_fkey',
     'weekly_progress_goal_school_fkey', 'weekly_progress_class_school_fkey', 'weekly_progress_entered_by_school_fkey',
     'master_schedule_entries_teacher_school_fkey', 'master_schedule_entries_class_period_school_fkey',
     'inclusion_assignments_schedule_entry_school_fkey', 'inclusion_assignments_teacher_school_fkey',
     'inclusion_assignments_class_period_school_fkey', 'student_schedule_entries_class_period_school_fkey',
     'student_schedule_entries_offering_school_fkey', 'student_schedule_entries_master_entry_school_fkey',
     'student_schedule_entries_teacher_school_fkey', 'student_course_requests_window_school_fkey',
     'student_course_request_items_request_school_fkey', 'student_course_request_items_offering_school_fkey',
     'student_graduation_progress_plan_school_fkey', 'student_course_history_repeat_of_school_fkey',
     'student_enrollments_reentry_of_school_fkey', 'district_ai_usage_school_district_fkey',
     'district_invitations_membership_district_fkey', 'district_invitations_membership_school_fkey')
UNION ALL
SELECT 'BLOCKER', 'column already exists', 'public.graduation_requirements', 'school_id'
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'graduation_requirements' AND column_name = 'school_id'
UNION ALL
SELECT 'BLOCKER', 'function already exists', 'private', p.proname
  FROM pg_catalog.pg_proc p
 WHERE p.pronamespace = 'private'::regnamespace
   AND p.proname IN ('fill_graduation_requirement_school', 'unbound_tenant_references');

-- 4. Current foreign keys on the tables R4-02 touches (drift visibility) -----
SELECT 'INFO' AS severity,
       c.conrelid::regclass::text AS on_table,
       c.conname,
       pg_catalog.pg_get_constraintdef(c.oid) AS definition,
       c.convalidated AS validated
  FROM pg_catalog.pg_constraint c
 WHERE c.contype = 'f'
   AND c.conrelid::regclass::text IN (
     'classes', 'data_entry_assignments', 'goals', 'weekly_progress', 'master_schedule_entries',
     'inclusion_assignments', 'student_schedule_entries', 'student_course_requests',
     'student_course_request_items', 'student_graduation_progress', 'student_course_history',
     'student_enrollments', 'district_ai_usage', 'district_invitations', 'graduation_requirements')
 ORDER BY 2, 3;

ROLLBACK;
