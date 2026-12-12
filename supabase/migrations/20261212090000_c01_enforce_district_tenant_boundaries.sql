-- C-01: enforce district ownership and prevent cross-district privilege escalation.
-- This migration is intentionally additive. It does not move or rewrite existing
-- membership rows. Validation fails closed if legacy rows violate the new rules.
-- The migration runner wraps each file in its own transaction, so this file
-- does not issue BEGIN/COMMIT itself.

-- A composite key lets PostgreSQL enforce that a campus and membership belong
-- to the same district, rather than validating each UUID independently.
ALTER TABLE public.schools
  ADD CONSTRAINT schools_id_district_id_unique UNIQUE (id, district_id);

-- A case-manager UUID alone is not enough to prove campus ownership. These
-- composite references prevent a student or related record in one campus
-- from being paired with a case manager belonging to another campus.
ALTER TABLE public.case_managers
  ADD CONSTRAINT case_managers_id_school_id_unique UNIQUE (id, school_id);

ALTER TABLE public.students
  ADD CONSTRAINT students_case_manager_school_fkey
  FOREIGN KEY (case_manager_id, school_id)
  REFERENCES public.case_managers (id, school_id)
  ON DELETE SET NULL (case_manager_id)
  NOT VALID;

ALTER TABLE public.weekly_progress
  ADD CONSTRAINT weekly_progress_case_manager_school_fkey
  FOREIGN KEY (case_manager_id, school_id)
  REFERENCES public.case_managers (id, school_id)
  ON DELETE RESTRICT
  NOT VALID;

ALTER TABLE public.meetings
  ADD CONSTRAINT meetings_case_manager_school_fkey
  FOREIGN KEY (case_manager_id, school_id)
  REFERENCES public.case_managers (id, school_id)
  ON DELETE SET NULL (case_manager_id)
  NOT VALID;

ALTER TABLE public.data_entry_assignments
  ADD CONSTRAINT data_entry_assignments_case_manager_school_fkey
  FOREIGN KEY (case_manager_id, school_id)
  REFERENCES public.case_managers (id, school_id)
  ON DELETE CASCADE
  NOT VALID;

ALTER TABLE public.students
  VALIDATE CONSTRAINT students_case_manager_school_fkey;
ALTER TABLE public.weekly_progress
  VALIDATE CONSTRAINT weekly_progress_case_manager_school_fkey;
ALTER TABLE public.meetings
  VALIDATE CONSTRAINT meetings_case_manager_school_fkey;
ALTER TABLE public.data_entry_assignments
  VALIDATE CONSTRAINT data_entry_assignments_case_manager_school_fkey;

ALTER TABLE public.user_memberships
  ADD CONSTRAINT user_memberships_school_district_fkey
  FOREIGN KEY (school_id, district_id)
  REFERENCES public.schools (id, district_id)
  ON DELETE CASCADE
  NOT VALID;

-- Admin roles must have an unambiguous scope. A school_admin membership is
-- campus-specific; a district_admin membership is district-wide.
ALTER TABLE public.user_memberships
  ADD CONSTRAINT user_memberships_district_admin_scope_check
  CHECK (role <> 'district_admin' OR school_id IS NULL)
  NOT VALID;

ALTER TABLE public.user_memberships
  ADD CONSTRAINT user_memberships_school_admin_scope_check
  CHECK (role <> 'school_admin' OR school_id IS NOT NULL)
  NOT VALID;

-- Validate existing data before enabling the stricter authorization rules.
-- If this raises, stop and inspect/remediate the legacy rows in an isolated
-- environment. Do not weaken the constraints to force a production migration.
ALTER TABLE public.user_memberships
  VALIDATE CONSTRAINT user_memberships_school_district_fkey;
ALTER TABLE public.user_memberships
  VALIDATE CONSTRAINT user_memberships_district_admin_scope_check;
ALTER TABLE public.user_memberships
  VALIDATE CONSTRAINT user_memberships_school_admin_scope_check;

-- District ownership of a campus is immutable through application SQL.
-- Transfers require a separately reviewed operational process, not an UPDATE
-- available to district or campus administrators.
CREATE OR REPLACE FUNCTION private.prevent_school_district_transfer()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.district_id IS DISTINCT FROM OLD.district_id THEN
    RAISE EXCEPTION 'Campus district ownership is immutable; cross-district transfers are not supported.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.prevent_school_district_transfer()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS prevent_school_district_transfer
  ON public.schools;

CREATE TRIGGER prevent_school_district_transfer
  BEFORE UPDATE OF district_id ON public.schools
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_school_district_transfer();

-- A membership cannot be moved between districts by changing its district_id.
-- To move a staff member, the source district revokes its membership and the
-- destination district independently provisions a new one.
CREATE OR REPLACE FUNCTION private.prevent_membership_district_reassignment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.district_id IS DISTINCT FROM OLD.district_id THEN
    RAISE EXCEPTION 'Membership district ownership is immutable; create a separately authorized membership instead.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.prevent_membership_district_reassignment()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS prevent_membership_district_reassignment
  ON public.user_memberships;

CREATE TRIGGER prevent_membership_district_reassignment
  BEFORE UPDATE OF district_id ON public.user_memberships
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_membership_district_reassignment();

-- This helper deliberately recognizes only a campus-scoped school_admin role.
-- District admins are handled separately and must have school_id IS NULL.
CREATE OR REPLACE FUNCTION private.is_campus_admin(p_school_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_memberships m
    JOIN public.schools s
      ON s.id = p_school_id
     AND s.district_id = m.district_id
    WHERE m.user_id = (SELECT auth.uid())
      AND m.is_active = true
      AND m.role = 'school_admin'
      AND m.school_id = s.id
  );
$function$;

REVOKE ALL ON FUNCTION private.is_campus_admin(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_campus_admin(uuid)
  TO authenticated;

-- Replace the broad legacy helper. Invalid legacy role/scope combinations
-- cannot grant administrator privileges, even before considering constraints.
CREATE OR REPLACE FUNCTION private.is_school_admin(p_school_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    private.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.schools s
      JOIN public.user_memberships m
        ON m.district_id = s.district_id
      WHERE s.id = p_school_id
        AND m.user_id = (SELECT auth.uid())
        AND m.is_active = true
        AND (
          (m.role = 'district_admin' AND m.school_id IS NULL)
          OR (m.role = 'school_admin' AND m.school_id = s.id)
        )
    );
$function$;

-- Keep the existing district-entitlement enforcement, but ensure that
-- school_admin never means district-wide and district_admin never means
-- campus-scoped. This is important for every RLS policy calling this helper.
CREATE OR REPLACE FUNCTION private.has_school_access(
  p_school_id uuid,
  p_module text DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    private.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.schools s
      JOIN public.user_memberships m
        ON m.district_id = s.district_id
       AND (m.school_id = s.id OR m.school_id IS NULL)
      WHERE s.id = p_school_id
        AND s.is_active = true
        AND m.user_id = (SELECT auth.uid())
        AND m.is_active = true
        AND (
          (m.role <> 'school_admin' OR m.school_id = s.id)
          AND (m.role <> 'district_admin' OR m.school_id IS NULL)
        )
        AND (
          p_module IS NULL
          OR (
            private.has_district_module_access(s.district_id, p_module)
            AND (
              m.role IN ('district_admin', 'school_admin')
              OR p_module = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[]))
              OR '*' = ANY(COALESCE(m.enabled_modules, ARRAY[]::text[]))
            )
          )
        )
    );
$function$;

REVOKE ALL ON FUNCTION private.is_school_admin(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_school_admin(uuid)
  TO authenticated;

REVOKE ALL ON FUNCTION private.has_school_access(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_school_access(uuid, text)
  TO authenticated;

-- Replace the unrestricted FOR ALL policy. District admins may manage
-- memberships only inside their district. School admins may manage only
-- ordinary staff memberships for campuses where they hold a campus-scoped
-- school_admin role; they cannot grant either administrator role or '*'.
DROP POLICY IF EXISTS memberships_admin_manage
  ON public.user_memberships;
DROP POLICY IF EXISTS memberships_platform_admin_manage
  ON public.user_memberships;
DROP POLICY IF EXISTS memberships_district_admin_manage
  ON public.user_memberships;
DROP POLICY IF EXISTS memberships_school_admin_manage
  ON public.user_memberships;

CREATE POLICY memberships_platform_admin_manage
  ON public.user_memberships
  FOR ALL TO authenticated
  USING (private.is_platform_admin())
  WITH CHECK (private.is_platform_admin());

CREATE POLICY memberships_district_admin_manage
  ON public.user_memberships
  FOR ALL TO authenticated
  USING (private.is_district_admin(district_id))
  WITH CHECK (
    private.is_district_admin(district_id)
    AND (
      school_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.schools s
        WHERE s.id = user_memberships.school_id
          AND s.district_id = user_memberships.district_id
      )
    )
  );

CREATE POLICY memberships_school_admin_manage
  ON public.user_memberships
  FOR ALL TO authenticated
  USING (
    school_id IS NOT NULL
    AND private.is_campus_admin(school_id)
    AND role NOT IN ('district_admin', 'school_admin')
  )
  WITH CHECK (
    school_id IS NOT NULL
    AND private.is_campus_admin(school_id)
    AND role NOT IN ('district_admin', 'school_admin')
    AND COALESCE(enabled_modules, ARRAY[]::text[])
      <@ ARRAY[
        'student_management',
        'student_portal',
        'student_data', -- legacy data-entry membership key
        'scheduler', -- legacy scheduling membership key
        'scheduling',
        'course_planning',
        'case_management',
        'inclusion',
        'graduation_tracking',
        'data_entry',
        'reporting',
        'ai_assistants'
      ]::text[]
  );
