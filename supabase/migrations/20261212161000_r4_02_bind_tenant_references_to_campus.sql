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
-- table here is campus-scoped. (The master-schedule and inclusion-support
-- pages currently list teachers and periods from every campus the user can
-- see, so a cross-campus pick there is now refused by these keys; that page
-- behaviour is tracked separately as F3.)
--
-- Existing data is never rewritten or deleted. The migration first counts rows
-- that would violate each new key and aborts, listing them, if any exist. Find
-- and resolve them beforehand with docs/security/R5A_REFERENCE_PREFLIGHT.sql
-- (read-only).
--
-- Not bound here (deliberately): user_profiles.active_school_id (a per-user
-- preference with no tenant column of its own, tracked as R4-08) and
-- membership_audit_events (an append-only log with no foreign keys by design).
-- The first is a reviewed exception in private.tenant_reference_exceptions();
-- the second has no foreign keys, so the guard has nothing to check.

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

-- Tenant-reference catalog guard (R5A.1: F1 + F2).
--
-- Tenant columns are recognised by name only: school_id (campus) and
-- district_id (district). public.schools (id = a campus, plus district_id) and
-- public.districts (id = a district) are the tenant roots. Every schema except
-- pg_* and information_schema is scanned, so Supabase-managed schemas (auth,
-- storage, ...) are included; they carry no tenant columns and produce no rows.
--
-- The guard reads each foreign key as its actual (child column -> parent
-- column) pairs, from unnest(conkey, confkey), for keys of any arity. Rules:
--
--   M1  A child tenant column must map to the same-named tenant column of a
--       non-root parent, or to schools.id / schools.district_id /
--       districts.id when the parent is a root. Anything else is reported.
--   M2  A non-tenant child column must not map onto a parent tenant column.
--
--   For every reference pair (child column -> parent column) into a tenant-
--   scoped parent, the required tenant bindings are:
--   B1  campus-scoped child -> campus-scoped parent: school_id -> school_id,
--       plus district_id -> district_id when both tables carry district_id.
--   B2  district-scoped child (district_id, no school_id) -> campus-scoped
--       parent: district_id -> district_id, which requires the parent to carry
--       district_id; otherwise the reference cannot be bound and is reported.
--   B3  any child -> district-scoped parent: district_id -> district_id; a
--       child without district_id cannot be bound and is reported.
--   B4  child.school_id -> schools.id: district_id -> district_id when the
--       child also carries district_id. child.district_id -> districts.id
--       needs nothing further. Any other column into a root is reported.
--   B5  An untenanted child (neither column) referencing a tenant-scoped
--       table or root is reported.
--   Each required binding must be satisfied by ONE validated foreign key from
--   the same child to the same parent that contains both the reference pair and
--   the tenant pair. Column order in the key definition does not matter; the
--   pairing does.
--   N1  A binding counts only if the satisfying key is enforced whenever the
--       reference names a parent row. Under MATCH SIMPLE (the default)
--       PostgreSQL skips the WHOLE key when ANY of its columns is NULL.
--       MATCH FULL is accepted as is: it rejects a row unless all key columns
--       are NULL or all are non-NULL, so a row with a non-NULL reference
--       carries every key column and the key is checked. (MATCH PARTIAL is not
--       implemented by PostgreSQL.) Under MATCH SIMPLE the binding is reported
--       unless BOTH hold:
--       (a) the child's binding tenant column is NOT NULL - always, whatever
--           unique indexes the parent has (a NULL tenant column skips the key
--           while the reference still names a row; e.g. a parent with
--           PRIMARY KEY (id, school_id), as every campus-partitioned table has);
--       (b) if the reference column maps to an IDENTITY column of the parent,
--           every other column of the key is NOT NULL.
--       Identity columns of a parent: the key attributes of its valid primary
--       key, plus the key attributes of every other unique index that is not
--       merely a superset of the primary key, minus the tenant columns. Only
--       key attributes count (pg_index.indnkeyatts): INCLUDE columns never do.
--       Partial, deferrable and not-yet-valid unique indexes still count
--       (conservative: they can still single out a row). Fail closed: if the
--       parent has no valid primary key, or any unique index on an expression,
--       every column of the parent counts as identity. A column mapped to a
--       non-identity parent column (e.g. a consistency column such as a period
--       mapped alongside the class id) is held only to rule (a).
--   T1  A uuid column whose name looks like a tenant reference (campus,
--       school, district or tenant ... _id) but is not school_id/district_id
--       and is in no foreign key is reported: an unrecognised tenant column
--       must not make a table look untenanted.
--
-- Reviewed exceptions live in private.tenant_reference_exceptions(). Each must
-- match a reported row exactly (child, column, parent, tenant column,
-- problem; NULL-safe); the suite asserts every exception is still needed and
-- that a defect on a different tenant column is not excused.

CREATE OR REPLACE FUNCTION private.tenant_reference_exceptions()
RETURNS TABLE (child text, col text, parent text, tenant_col text, problem text, reason text)
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $fn$
  VALUES
    ('public.user_profiles', 'active_school_id', 'public.schools', NULL::text,
     'untenanted child references a tenant-scoped table',
     'Per-user UI preference with no tenant column of its own; not used for authorization. Restricting it is tracked as R4-08.'),
    ('public.district_invitations', 'membership_id', 'public.user_memberships', 'school_id',
     'nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL',
     'District-level invitations have no campus (school_id NULL). Every row is still bound to its district by district_invitations_membership_district_fkey; campus invitations are bound by district_invitations_membership_school_fkey.')
$fn$;

REVOKE ALL ON FUNCTION private.tenant_reference_exceptions() FROM PUBLIC;

CREATE FUNCTION private.unbound_tenant_references(p_apply_exceptions boolean DEFAULT true)
RETURNS TABLE (child text, col text, parent text, tenant_col text, problem text)
LANGUAGE sql
STABLE
SET search_path = ''
AS $fn$
  WITH scanned_rel AS (
    SELECT c.oid
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p')
       AND n.nspname !~ '^pg_'
       AND n.nspname <> 'information_schema'
  ),
  tcol AS (   -- tenant columns of every scanned table
    SELECT a.attrelid AS rel, a.attnum, a.attname::text AS tname, a.attnotnull
      FROM pg_catalog.pg_attribute a
     WHERE a.attrelid IN (SELECT oid FROM scanned_rel)
       AND a.attname IN ('school_id', 'district_id')
       AND a.attnum > 0 AND NOT a.attisdropped
  ),
  roots AS (
    SELECT to_regclass('public.schools')::oid AS rel, 'schools'::text AS kind
    UNION ALL
    SELECT to_regclass('public.districts')::oid, 'districts'
  ),
  scope AS (  -- tenant scope of a table
    SELECT r.oid AS rel,
           EXISTS (SELECT 1 FROM tcol t WHERE t.rel = r.oid AND t.tname = 'school_id')   AS has_school,
           EXISTS (SELECT 1 FROM tcol t WHERE t.rel = r.oid AND t.tname = 'district_id') AS has_district,
           (SELECT kind FROM roots WHERE roots.rel = r.oid)                              AS root_kind
      FROM scanned_rel r
  ),
  pairs AS (  -- one row per (child column -> parent column) pair of every FK
    SELECT k.oid AS con, k.conrelid AS crel, k.confrelid AS prel, k.convalidated AS valid,
           k.confmatchtype AS matchtype, u.ck, u.pk,
           ca.attname::text AS cname, pa.attname::text AS pname
      FROM pg_catalog.pg_constraint k
      CROSS JOIN LATERAL unnest(k.conkey, k.confkey) AS u(ck, pk)
      JOIN pg_catalog.pg_attribute ca ON ca.attrelid = k.conrelid  AND ca.attnum = u.ck
      JOIN pg_catalog.pg_attribute pa ON pa.attrelid = k.confrelid AND pa.attnum = u.pk
     WHERE k.contype = 'f'
       AND (k.conrelid IN (SELECT oid FROM scanned_rel) OR k.confrelid IN (SELECT oid FROM scanned_rel))
  ),
  p AS (      -- pairs annotated with scopes
    SELECT x.*,
           ct.tname AS c_tenant,                          -- child column is a tenant column?
           pt.tname AS p_tenant,                          -- parent column is a tenant column?
           cs.has_school AS c_school, cs.has_district AS c_district, cs.root_kind AS c_root,
           ps.has_school AS p_school, ps.has_district AS p_district, ps.root_kind AS p_root,
           (ps.has_school OR ps.has_district OR ps.root_kind IS NOT NULL) AS p_tenanted
      FROM pairs x
      LEFT JOIN tcol ct ON ct.rel = x.crel AND ct.attnum = x.ck
      LEFT JOIN tcol pt ON pt.rel = x.prel AND pt.attnum = x.pk
      LEFT JOIN scope cs ON cs.rel = x.crel
      LEFT JOIN scope ps ON ps.rel = x.prel
  ),
  mapping_problems AS (
    -- M1: tenant column mapped to the wrong parent column
    SELECT crel, cname, prel, c_tenant AS tname,
           'tenant column mapped to the wrong parent column (' || cname || ' -> ' || pname || ')' AS problem
      FROM p
     WHERE c_tenant IS NOT NULL
       -- NULL-safe: p_root / p_tenant are NULL for ordinary columns, and a NULL
       -- here must count as "not allowed", never drop the row.
       AND NOT coalesce(
             (p_root = 'schools'   AND ((c_tenant = 'school_id' AND pname = 'id') OR (c_tenant = 'district_id' AND pname = 'district_id')))
          OR (p_root = 'districts' AND c_tenant = 'district_id' AND pname = 'id')
          OR (p_root IS NULL AND p_tenant IS NOT DISTINCT FROM c_tenant),
          false)
    UNION ALL
    -- M2: non-tenant column mapped onto a parent tenant column
    SELECT crel, cname, prel, p_tenant,
           'non-tenant column mapped onto a parent tenant column (' || cname || ' -> ' || pname || ')'
      FROM p
     WHERE c_tenant IS NULL AND p_tenant IS NOT NULL AND p_root IS NULL
  ),
  refs AS (   -- distinct reference pairs into a tenant-scoped parent
    SELECT DISTINCT crel, prel, ck, pk, cname, pname, c_tenant,
           c_school, c_district, p_school, p_district, p_root
      FROM p
     WHERE p_tenanted
       AND (c_tenant IS NULL OR (p_root = 'schools' AND c_tenant = 'school_id' AND pname = 'id'))
  ),
  requirements AS (
    -- B5: untenanted child
    SELECT crel, ck, prel, pk, cname, NULL::text AS tname,
           'untenanted child references a tenant-scoped table' AS problem
      FROM refs WHERE NOT c_school AND NOT c_district
    UNION ALL
    -- B4: a non-tenant column into a root
    SELECT crel, ck, prel, pk, cname, NULL, 'non-tenant column references a tenant root table'
      FROM refs WHERE p_root IS NOT NULL AND c_tenant IS NULL AND (c_school OR c_district)
    UNION ALL
    -- B4: child.school_id -> schools.id, bind district when the child has one
    SELECT crel, ck, prel, pk, cname, 'district_id', NULL
      FROM refs WHERE p_root = 'schools' AND c_tenant = 'school_id' AND c_district
    UNION ALL
    -- B1: campus child -> campus parent
    SELECT crel, ck, prel, pk, cname, 'school_id', NULL
      FROM refs WHERE p_root IS NULL AND c_tenant IS NULL AND p_school AND c_school
    UNION ALL
    -- B1/B2/B3: district binding wherever both sides carry district_id
    SELECT crel, ck, prel, pk, cname, 'district_id', NULL
      FROM refs WHERE p_root IS NULL AND c_tenant IS NULL AND p_district AND c_district
    UNION ALL
    -- B2: district-scoped child -> campus parent without district_id
    SELECT crel, ck, prel, pk, cname, NULL,
           'district-scoped child references a campus-scoped table that has no district_id to bind'
      FROM refs WHERE p_root IS NULL AND c_tenant IS NULL AND p_school AND NOT c_school AND c_district AND NOT p_district
    UNION ALL
    -- B3: child without district_id -> district-scoped parent
    SELECT crel, ck, prel, pk, cname, NULL,
           'child without district_id references a district-scoped table'
      FROM refs WHERE p_root IS NULL AND c_tenant IS NULL AND p_district AND NOT p_school AND NOT c_district AND (c_school)
  ),
  -- Unique indexes of scanned tables, with KEY attributes only (no INCLUDE).
  uidx AS (
    SELECT i.indrelid AS rel, i.indisprimary AS is_pk, i.indisvalid AS is_valid,
           (SELECT array_agg(u.att ORDER BY u.n)
              FROM unnest(i.indkey::int2[]) WITH ORDINALITY AS u(att, n)
             WHERE u.n <= i.indnkeyatts) AS keyatts
      FROM pg_catalog.pg_index i
     WHERE i.indisunique
       AND i.indrelid IN (SELECT oid FROM scanned_rel)
  ),
  -- Parents whose identity cannot be classified: no valid primary key, or a
  -- unique index on an expression. Every column of these counts as identity.
  unclassified AS (
    SELECT r.oid AS rel FROM scanned_rel r
     WHERE NOT EXISTS (SELECT 1 FROM uidx u WHERE u.rel = r.oid AND u.is_pk AND u.is_valid)
        OR EXISTS (SELECT 1 FROM uidx u WHERE u.rel = r.oid AND 0 = ANY (u.keyatts))
  ),
  -- Identity columns: PK key attributes plus those of unique indexes that are
  -- not supersets of the PK, minus tenant columns.
  identity_cols AS (
    SELECT DISTINCT u.rel, a.att
      FROM uidx u
      JOIN uidx pk ON pk.rel = u.rel AND pk.is_pk AND pk.is_valid
      CROSS JOIN LATERAL unnest(u.keyatts) AS a(att)
     WHERE (u.is_pk OR NOT (u.keyatts @> pk.keyatts))
       AND NOT EXISTS (SELECT 1 FROM tcol t WHERE t.rel = u.rel AND t.attnum = a.att)
  ),
  binding_checks AS (
    SELECT q.*,
           EXISTS (
             SELECT 1 FROM pairs r1
               JOIN pairs r2 ON r2.con = r1.con
               JOIN tcol cta ON cta.rel = q.crel AND cta.tname = q.tname AND cta.attnum = r2.ck
               JOIN tcol pta ON pta.rel = q.prel AND pta.tname = q.tname AND pta.attnum = r2.pk
              WHERE r1.crel = q.crel AND r1.prel = q.prel AND r1.valid
                AND r1.ck = q.ck AND r1.pk = q.pk
           ) AS bound,
           EXISTS (
             SELECT 1 FROM pairs r1
               JOIN pairs r2 ON r2.con = r1.con
               JOIN tcol cta ON cta.rel = q.crel AND cta.tname = q.tname AND cta.attnum = r2.ck
               JOIN tcol pta ON pta.rel = q.prel AND pta.tname = q.tname AND pta.attnum = r2.pk
              WHERE r1.crel = q.crel AND r1.prel = q.prel AND r1.valid
                AND r1.ck = q.ck AND r1.pk = q.pk
                -- N1: MATCH FULL, or (a) the binding tenant column is NOT NULL
                -- and (b) when the reference maps to a parent identity column,
                -- no other column of this key is nullable.
                AND (r1.matchtype = 'f' OR (
                       cta.attnotnull
                       AND NOT (
                         (   EXISTS (SELECT 1 FROM unclassified u WHERE u.rel = q.prel)
                          OR EXISTS (SELECT 1 FROM identity_cols ic WHERE ic.rel = q.prel AND ic.att = q.pk))
                         AND EXISTS (
                               SELECT 1 FROM pairs r3
                                 JOIN pg_catalog.pg_attribute a3 ON a3.attrelid = r3.crel AND a3.attnum = r3.ck
                                WHERE r3.con = r1.con
                                  AND r3.ck <> q.ck
                                  AND NOT a3.attnotnull))))
           ) AS bound_not_null
      FROM requirements q
     WHERE q.problem IS NULL
  ),
  problems AS (
    SELECT crel, cname, prel, tname, problem FROM mapping_problems
    UNION ALL
    SELECT crel, cname, prel, tname, problem FROM requirements WHERE problem IS NOT NULL
    UNION ALL
    SELECT crel, cname, prel, tname,
           CASE WHEN NOT bound
                THEN 'no validated foreign key binds the reference to its tenant column'
                ELSE 'nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL'
           END
      FROM binding_checks
     WHERE NOT bound OR NOT bound_not_null
    UNION ALL
    -- T1: unrecognised tenant-like uuid column with no foreign key
    SELECT a.attrelid, a.attname::text, NULL::oid, NULL::text,
           'tenant-like column is not school_id/district_id and has no foreign key'
      FROM pg_catalog.pg_attribute a
     WHERE a.attrelid IN (SELECT oid FROM scanned_rel)
       AND a.attnum > 0 AND NOT a.attisdropped
       AND a.atttypid = 'uuid'::regtype
       AND a.attname ~ '(campus|school|district|tenant)'
       AND a.attname ~ '_id$'
       AND a.attname NOT IN ('school_id', 'district_id')
       AND NOT EXISTS (SELECT 1 FROM pairs x WHERE x.crel = a.attrelid AND x.ck = a.attnum)
  ),
  reported AS (
    SELECT DISTINCT crel::regclass::text AS child, cname AS col,
           CASE WHEN prel IS NULL THEN NULL ELSE prel::regclass::text END AS parent,
           tname AS tenant_col, problem
      FROM problems
  )
  SELECT r.child, r.col, r.parent, r.tenant_col, r.problem
    FROM reported r
   WHERE NOT (p_apply_exceptions AND EXISTS (
           SELECT 1 FROM private.tenant_reference_exceptions() e
            WHERE e.child = r.child AND e.col = r.col
              AND e.parent IS NOT DISTINCT FROM r.parent
              AND e.tenant_col IS NOT DISTINCT FROM r.tenant_col
              AND e.problem = r.problem))
   ORDER BY 1, 2, 3, 5;
$fn$;

REVOKE ALL ON FUNCTION private.unbound_tenant_references(boolean) FROM PUBLIC;

-- Guard: the migration fails if any tenant-implying reference is unbound,
-- mis-mapped or otherwise reported (after the reviewed exceptions).
DO $guard$
DECLARE
  v_unbound text;
BEGIN
  SELECT string_agg(format('%s.%s -> %s: %s', fk.child, fk.col, coalesce(fk.parent, '-'), fk.problem), '; '
                    ORDER BY fk.child, fk.col)
    INTO v_unbound
    FROM private.unbound_tenant_references() fk;
  IF v_unbound IS NOT NULL THEN
    RAISE EXCEPTION 'R4-02: tenant reference guard failed: %', v_unbound;
  END IF;
END
$guard$;
