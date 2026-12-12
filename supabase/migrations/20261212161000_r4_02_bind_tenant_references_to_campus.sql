-- R4-02: every tenant-implying foreign key must stay inside its tenant.
--
-- Before this migration these references were plain single-column foreign
-- keys. Row-level security checks the row being written, not the row it
-- points at, so a user with write access to one campus could point a record at
-- another district's object if they knew its UUID. Those links then let the
-- other district's own deletes cascade into, null out, or be blocked by rows it
-- cannot see.
--
-- Each reference below becomes a composite foreign key that includes the
-- tenant column, so the referenced row must be on the same campus (or, for the
-- two district-level references, in the same district). Composite foreign keys
-- are checked on INSERT and UPDATE for every role, including service_role and
-- SECURITY DEFINER functions. Because no cross-tenant link can exist, a delete
-- (and its CASCADE / SET NULL / RESTRICT action) can only ever touch rows of the
-- same tenant. ON DELETE actions mirror the existing single-column keys; SET
-- NULL only clears the reference column, never the tenant column.
--
-- Same-district, cross-campus references are refused too: every referenced
-- table here is campus-scoped and the application only offers same-campus
-- choices.
--
-- Existing data is never rewritten or deleted. The migration first counts rows
-- that would violate each new key and aborts, listing them, if any exist. Find
-- and resolve them beforehand with docs/security/R5A_REFERENCE_PREFLIGHT.sql
-- (read-only).
--
-- Out of scope here (deliberately): user_profiles.active_school_id (a per-user
-- preference with no tenant column of its own, tracked as R4-08) and
-- membership_audit_events (an append-only log with no foreign keys by design).

DO $precheck$
DECLARE
  v_report text;
BEGIN
  WITH violations(reference, n) AS (
    SELECT 'classes.class_period_id', count(*) FROM public.classes c JOIN public.class_periods p ON p.id = c.class_period_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'data_entry_assignments.class_id', count(*) FROM public.data_entry_assignments c JOIN public.classes p ON p.id = c.class_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'goals.class_id', count(*) FROM public.goals c JOIN public.classes p ON p.id = c.class_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'weekly_progress.goal_id', count(*) FROM public.weekly_progress c JOIN public.goals p ON p.id = c.goal_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'weekly_progress.class_id', count(*) FROM public.weekly_progress c JOIN public.classes p ON p.id = c.class_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'weekly_progress.entered_by_id', count(*) FROM public.weekly_progress c JOIN public.data_entry_people p ON p.id = c.entered_by_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'master_schedule_entries.teacher_id', count(*) FROM public.master_schedule_entries c JOIN public.teachers p ON p.id = c.teacher_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'master_schedule_entries.class_period_id', count(*) FROM public.master_schedule_entries c JOIN public.class_periods p ON p.id = c.class_period_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'inclusion_assignments.schedule_entry_id', count(*) FROM public.inclusion_assignments c JOIN public.master_schedule_entries p ON p.id = c.schedule_entry_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'inclusion_assignments.inclusion_teacher_id', count(*) FROM public.inclusion_assignments c JOIN public.teachers p ON p.id = c.inclusion_teacher_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'inclusion_assignments.class_period_id', count(*) FROM public.inclusion_assignments c JOIN public.class_periods p ON p.id = c.class_period_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'student_schedule_entries.class_period_id', count(*) FROM public.student_schedule_entries c JOIN public.class_periods p ON p.id = c.class_period_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'student_schedule_entries.course_offering_id', count(*) FROM public.student_schedule_entries c JOIN public.course_offerings p ON p.id = c.course_offering_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'student_schedule_entries.master_schedule_entry_id', count(*) FROM public.student_schedule_entries c JOIN public.master_schedule_entries p ON p.id = c.master_schedule_entry_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'student_schedule_entries.teacher_id', count(*) FROM public.student_schedule_entries c JOIN public.teachers p ON p.id = c.teacher_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'student_course_requests.window_id', count(*) FROM public.student_course_requests c JOIN public.course_selection_windows p ON p.id = c.window_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'student_course_request_items.request_id', count(*) FROM public.student_course_request_items c JOIN public.student_course_requests p ON p.id = c.request_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'student_course_request_items.course_offering_id', count(*) FROM public.student_course_request_items c JOIN public.course_offerings p ON p.id = c.course_offering_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'student_graduation_progress.graduation_plan_id', count(*) FROM public.student_graduation_progress c JOIN public.graduation_plans p ON p.id = c.graduation_plan_id WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'student_course_history.repeat_of', count(*) FROM public.student_course_history c JOIN public.student_course_history p ON p.id = c.repeat_of WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'student_enrollments.reentry_of', count(*) FROM public.student_enrollments c JOIN public.student_enrollments p ON p.id = c.reentry_of WHERE p.school_id <> c.school_id
    UNION ALL SELECT 'district_ai_usage.school_id', count(*) FROM public.district_ai_usage c JOIN public.schools p ON p.id = c.school_id WHERE p.district_id <> c.district_id
    UNION ALL SELECT 'district_invitations.membership_id (district)', count(*) FROM public.district_invitations c JOIN public.user_memberships p ON p.id = c.membership_id WHERE p.district_id <> c.district_id
    UNION ALL SELECT 'district_invitations.membership_id (campus)', count(*) FROM public.district_invitations c JOIN public.user_memberships p ON p.id = c.membership_id WHERE c.school_id IS NOT NULL AND p.school_id IS DISTINCT FROM c.school_id
  )
  SELECT string_agg(reference || ' = ' || n, ', ' ORDER BY reference)
    INTO v_report
    FROM violations
   WHERE n > 0;

  IF v_report IS NOT NULL THEN
    RAISE EXCEPTION 'R4-02: existing cross-tenant references must be resolved before this migration (nothing was changed): %', v_report
      USING HINT = 'Run docs/security/R5A_REFERENCE_PREFLIGHT.sql (read-only) to list the rows.';
  END IF;
END
$precheck$;

-- Targets for the composite keys. Each is (id, tenant), and id is already the
-- primary key, so these add no new restriction on the parent tables.
ALTER TABLE public.class_periods            ADD CONSTRAINT class_periods_id_school_id_key            UNIQUE (id, school_id);
ALTER TABLE public.classes                  ADD CONSTRAINT classes_id_school_id_key                  UNIQUE (id, school_id);
ALTER TABLE public.teachers                 ADD CONSTRAINT teachers_id_school_id_key                 UNIQUE (id, school_id);
ALTER TABLE public.goals                    ADD CONSTRAINT goals_id_school_id_key                    UNIQUE (id, school_id);
ALTER TABLE public.master_schedule_entries  ADD CONSTRAINT master_schedule_entries_id_school_id_key  UNIQUE (id, school_id);
ALTER TABLE public.course_offerings         ADD CONSTRAINT course_offerings_id_school_id_key         UNIQUE (id, school_id);
ALTER TABLE public.course_selection_windows ADD CONSTRAINT course_selection_windows_id_school_id_key UNIQUE (id, school_id);
ALTER TABLE public.student_course_history   ADD CONSTRAINT student_course_history_id_school_id_key   UNIQUE (id, school_id);
ALTER TABLE public.student_enrollments      ADD CONSTRAINT student_enrollments_id_school_id_key      UNIQUE (id, school_id);
ALTER TABLE public.user_memberships         ADD CONSTRAINT user_memberships_id_district_id_key       UNIQUE (id, district_id);
ALTER TABLE public.user_memberships         ADD CONSTRAINT user_memberships_id_school_id_key         UNIQUE (id, school_id);
-- graduation_plans (id, school_id), student_course_requests (id, school_id),
-- data_entry_people (id, school_id) and schools (id, district_id) already exist.

-- Classes and goals --------------------------------------------------------
ALTER TABLE public.classes ADD CONSTRAINT classes_class_period_school_fkey
  FOREIGN KEY (class_period_id, school_id) REFERENCES public.class_periods (id, school_id)
  ON DELETE SET NULL (class_period_id) NOT VALID;

ALTER TABLE public.data_entry_assignments ADD CONSTRAINT data_entry_assignments_class_school_fkey
  FOREIGN KEY (class_id, school_id) REFERENCES public.classes (id, school_id)
  ON DELETE CASCADE NOT VALID;

ALTER TABLE public.goals ADD CONSTRAINT goals_class_school_fkey
  FOREIGN KEY (class_id, school_id) REFERENCES public.classes (id, school_id)
  ON DELETE SET NULL (class_id) NOT VALID;

-- Progress -----------------------------------------------------------------
ALTER TABLE public.weekly_progress ADD CONSTRAINT weekly_progress_goal_school_fkey
  FOREIGN KEY (goal_id, school_id) REFERENCES public.goals (id, school_id)
  ON DELETE SET NULL (goal_id) NOT VALID;

ALTER TABLE public.weekly_progress ADD CONSTRAINT weekly_progress_class_school_fkey
  FOREIGN KEY (class_id, school_id) REFERENCES public.classes (id, school_id)
  ON DELETE SET NULL (class_id) NOT VALID;

ALTER TABLE public.weekly_progress ADD CONSTRAINT weekly_progress_entered_by_school_fkey
  FOREIGN KEY (entered_by_id, school_id) REFERENCES public.data_entry_people (id, school_id)
  ON DELETE SET NULL (entered_by_id) NOT VALID;

-- Master schedule and inclusion support ----------------------------------
ALTER TABLE public.master_schedule_entries ADD CONSTRAINT master_schedule_entries_teacher_school_fkey
  FOREIGN KEY (teacher_id, school_id) REFERENCES public.teachers (id, school_id)
  ON DELETE RESTRICT NOT VALID;

ALTER TABLE public.master_schedule_entries ADD CONSTRAINT master_schedule_entries_class_period_school_fkey
  FOREIGN KEY (class_period_id, school_id) REFERENCES public.class_periods (id, school_id)
  ON DELETE RESTRICT NOT VALID;

ALTER TABLE public.inclusion_assignments ADD CONSTRAINT inclusion_assignments_schedule_entry_school_fkey
  FOREIGN KEY (schedule_entry_id, school_id) REFERENCES public.master_schedule_entries (id, school_id)
  ON DELETE CASCADE NOT VALID;

ALTER TABLE public.inclusion_assignments ADD CONSTRAINT inclusion_assignments_teacher_school_fkey
  FOREIGN KEY (inclusion_teacher_id, school_id) REFERENCES public.teachers (id, school_id)
  ON DELETE RESTRICT NOT VALID;

ALTER TABLE public.inclusion_assignments ADD CONSTRAINT inclusion_assignments_class_period_school_fkey
  FOREIGN KEY (class_period_id, school_id) REFERENCES public.class_periods (id, school_id)
  ON DELETE RESTRICT NOT VALID;

-- Student schedules --------------------------------------------------------
ALTER TABLE public.student_schedule_entries ADD CONSTRAINT student_schedule_entries_class_period_school_fkey
  FOREIGN KEY (class_period_id, school_id) REFERENCES public.class_periods (id, school_id)
  ON DELETE RESTRICT NOT VALID;

ALTER TABLE public.student_schedule_entries ADD CONSTRAINT student_schedule_entries_offering_school_fkey
  FOREIGN KEY (course_offering_id, school_id) REFERENCES public.course_offerings (id, school_id)
  ON DELETE SET NULL (course_offering_id) NOT VALID;

ALTER TABLE public.student_schedule_entries ADD CONSTRAINT student_schedule_entries_master_entry_school_fkey
  FOREIGN KEY (master_schedule_entry_id, school_id) REFERENCES public.master_schedule_entries (id, school_id)
  ON DELETE SET NULL (master_schedule_entry_id) NOT VALID;

ALTER TABLE public.student_schedule_entries ADD CONSTRAINT student_schedule_entries_teacher_school_fkey
  FOREIGN KEY (teacher_id, school_id) REFERENCES public.teachers (id, school_id)
  ON DELETE SET NULL (teacher_id) NOT VALID;

-- Course requests ----------------------------------------------------------
ALTER TABLE public.student_course_requests ADD CONSTRAINT student_course_requests_window_school_fkey
  FOREIGN KEY (window_id, school_id) REFERENCES public.course_selection_windows (id, school_id)
  ON DELETE CASCADE NOT VALID;

ALTER TABLE public.student_course_request_items ADD CONSTRAINT student_course_request_items_request_school_fkey
  FOREIGN KEY (request_id, school_id) REFERENCES public.student_course_requests (id, school_id)
  ON DELETE CASCADE NOT VALID;

ALTER TABLE public.student_course_request_items ADD CONSTRAINT student_course_request_items_offering_school_fkey
  FOREIGN KEY (course_offering_id, school_id) REFERENCES public.course_offerings (id, school_id)
  ON DELETE RESTRICT NOT VALID;

-- Graduation, course history, enrollment ----------------------------------
ALTER TABLE public.student_graduation_progress ADD CONSTRAINT student_graduation_progress_plan_school_fkey
  FOREIGN KEY (graduation_plan_id, school_id) REFERENCES public.graduation_plans (id, school_id)
  ON DELETE SET NULL (graduation_plan_id) NOT VALID;

ALTER TABLE public.student_course_history ADD CONSTRAINT student_course_history_repeat_of_school_fkey
  FOREIGN KEY (repeat_of, school_id) REFERENCES public.student_course_history (id, school_id)
  ON DELETE SET NULL (repeat_of) NOT VALID;

ALTER TABLE public.student_enrollments ADD CONSTRAINT student_enrollments_reentry_of_school_fkey
  FOREIGN KEY (reentry_of, school_id) REFERENCES public.student_enrollments (id, school_id)
  ON DELETE SET NULL (reentry_of) NOT VALID;

-- District-level references -------------------------------------------------
ALTER TABLE public.district_ai_usage ADD CONSTRAINT district_ai_usage_school_district_fkey
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (id, district_id)
  ON DELETE SET NULL (school_id) NOT VALID;

ALTER TABLE public.district_invitations ADD CONSTRAINT district_invitations_membership_district_fkey
  FOREIGN KEY (membership_id, district_id) REFERENCES public.user_memberships (id, district_id)
  ON DELETE SET NULL (membership_id) NOT VALID;

-- A campus invitation's membership must also be on that campus. (A composite
-- key is skipped when any of its columns is NULL, so district-level invitations,
-- which have no school_id, are covered by the district key above.)
ALTER TABLE public.district_invitations ADD CONSTRAINT district_invitations_membership_school_fkey
  FOREIGN KEY (membership_id, school_id) REFERENCES public.user_memberships (id, school_id)
  ON DELETE SET NULL (membership_id) NOT VALID;

-- Validate every key. The pre-check above already proved there are no
-- violations; VALIDATE is the authoritative check.
ALTER TABLE public.classes                      VALIDATE CONSTRAINT classes_class_period_school_fkey;
ALTER TABLE public.data_entry_assignments       VALIDATE CONSTRAINT data_entry_assignments_class_school_fkey;
ALTER TABLE public.goals                        VALIDATE CONSTRAINT goals_class_school_fkey;
ALTER TABLE public.weekly_progress              VALIDATE CONSTRAINT weekly_progress_goal_school_fkey;
ALTER TABLE public.weekly_progress              VALIDATE CONSTRAINT weekly_progress_class_school_fkey;
ALTER TABLE public.weekly_progress              VALIDATE CONSTRAINT weekly_progress_entered_by_school_fkey;
ALTER TABLE public.master_schedule_entries      VALIDATE CONSTRAINT master_schedule_entries_teacher_school_fkey;
ALTER TABLE public.master_schedule_entries      VALIDATE CONSTRAINT master_schedule_entries_class_period_school_fkey;
ALTER TABLE public.inclusion_assignments        VALIDATE CONSTRAINT inclusion_assignments_schedule_entry_school_fkey;
ALTER TABLE public.inclusion_assignments        VALIDATE CONSTRAINT inclusion_assignments_teacher_school_fkey;
ALTER TABLE public.inclusion_assignments        VALIDATE CONSTRAINT inclusion_assignments_class_period_school_fkey;
ALTER TABLE public.student_schedule_entries     VALIDATE CONSTRAINT student_schedule_entries_class_period_school_fkey;
ALTER TABLE public.student_schedule_entries     VALIDATE CONSTRAINT student_schedule_entries_offering_school_fkey;
ALTER TABLE public.student_schedule_entries     VALIDATE CONSTRAINT student_schedule_entries_master_entry_school_fkey;
ALTER TABLE public.student_schedule_entries     VALIDATE CONSTRAINT student_schedule_entries_teacher_school_fkey;
ALTER TABLE public.student_course_requests      VALIDATE CONSTRAINT student_course_requests_window_school_fkey;
ALTER TABLE public.student_course_request_items VALIDATE CONSTRAINT student_course_request_items_request_school_fkey;
ALTER TABLE public.student_course_request_items VALIDATE CONSTRAINT student_course_request_items_offering_school_fkey;
ALTER TABLE public.student_graduation_progress  VALIDATE CONSTRAINT student_graduation_progress_plan_school_fkey;
ALTER TABLE public.student_course_history       VALIDATE CONSTRAINT student_course_history_repeat_of_school_fkey;
ALTER TABLE public.student_enrollments          VALIDATE CONSTRAINT student_enrollments_reentry_of_school_fkey;
ALTER TABLE public.district_ai_usage            VALIDATE CONSTRAINT district_ai_usage_school_district_fkey;
ALTER TABLE public.district_invitations         VALIDATE CONSTRAINT district_invitations_membership_district_fkey;
ALTER TABLE public.district_invitations         VALIDATE CONSTRAINT district_invitations_membership_school_fkey;

-- Catalog check: every single-column foreign key in public whose child table
-- and parent table share a tenant column (school_id, or district_id; schools
-- counts as carrying district_id) must also be covered by a foreign key on the
-- same child and parent that includes that tenant column. Returns the
-- references that are not. Used by the guard below and by the regression
-- suite, so a reference added later without a tenant binding is caught.
CREATE OR REPLACE FUNCTION private.unbound_tenant_references()
RETURNS TABLE (child text, col text, parent text, tenant_col text)
LANGUAGE sql
STABLE
SET search_path = ''
AS $fn$
  WITH single_fk AS (
    SELECT c.conrelid, c.confrelid, a.attname AS col
      FROM pg_catalog.pg_constraint c
      JOIN pg_catalog.pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.contype = 'f'
       AND c.connamespace = 'public'::regnamespace
       AND c.confrelid IN (SELECT oid FROM pg_catalog.pg_class WHERE relnamespace = 'public'::regnamespace)
       AND cardinality(c.conkey) = 1
  ),
  tenant_cols AS (
    SELECT a.attrelid, a.attname
      FROM pg_catalog.pg_attribute a
     WHERE a.attname IN ('school_id', 'district_id') AND a.attnum > 0 AND NOT a.attisdropped
  ),
  shared AS (
    SELECT f.conrelid, f.confrelid, f.col, t.attname AS tenant_col
      FROM single_fk f
      JOIN tenant_cols t ON t.attrelid = f.conrelid
     WHERE t.attname <> f.col
       AND EXISTS (SELECT 1 FROM tenant_cols p WHERE p.attrelid = f.confrelid AND p.attname = t.attname)
  )
  SELECT s.conrelid::regclass::text, s.col, s.confrelid::regclass::text, s.tenant_col
    FROM shared s
   WHERE NOT EXISTS (
     SELECT 1
       FROM pg_catalog.pg_constraint k
      WHERE k.contype = 'f'
        AND k.conrelid = s.conrelid
        AND k.confrelid = s.confrelid
        AND k.convalidated
        AND (SELECT array_agg(a.attname) FROM pg_catalog.pg_attribute a
              WHERE a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey))
            @> ARRAY[s.col, s.tenant_col]::name[]
   );
$fn$;

REVOKE ALL ON FUNCTION private.unbound_tenant_references() FROM PUBLIC;

-- Guard: the migration fails if any tenant-implying reference is still unbound.
DO $guard$
DECLARE
  v_unbound text;
BEGIN
  SELECT string_agg(format('%s(%s) -> %s', fk.child, fk.col, fk.parent), ', ' ORDER BY fk.child, fk.col)
    INTO v_unbound
    FROM private.unbound_tenant_references() fk;
  IF v_unbound IS NOT NULL THEN
    RAISE EXCEPTION 'R4-02: unbound tenant references remain: %', v_unbound;
  END IF;
END
$guard$;
