-- N-1: records must never change campus or district after they are created.
--
-- C-01 made schools.district_id and user_memberships.district_id immutable,
-- but a record's own school_id could still be rewritten by any user who was
-- authorized in both the old and the new location (for example a case manager
-- with memberships in two districts, or a district admin in two districts).
-- That moved goals, progress notes, meetings, students and staff rows from one
-- district into another.
--
-- This migration adds one fail-closed BEFORE UPDATE trigger to every table
-- that carries a school_id (26 tables) or is owned by a district directly
-- (district_module_entitlements, district_ai_assistant_settings). It applies to
-- every role, including platform administrators and service_role. There is no
-- session flag or role exemption: a same-district campus transfer must be
-- built later as a separate, audited workflow.
--
-- Rules, evaluated against the final NEW row (the trigger is named so that it
-- runs after the other BEFORE UPDATE triggers on the same table):
--   1. district_id may never change.
--   2. school_id may never change. The error states whether the attempted move
--      crossed districts, stayed inside one district, or could not be resolved.
--      Single exception: school_id becoming NULL because the referenced campus
--      row no longer exists (an ON DELETE SET NULL foreign-key action).
--   3. student_id may change only to a student in the same district as the
--      record's campus, or to NULL. Unresolvable students fail closed.
--
-- Same-campus corrections (for example re-pointing a goal to the right student
-- on the same campus) remain possible; the composite (student_id, school_id)
-- foreign keys already pin the student to the record's campus.

CREATE OR REPLACE FUNCTION private.enforce_record_tenancy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  old_row jsonb := to_jsonb(OLD);
  new_row jsonb := to_jsonb(NEW);
  old_school uuid;
  new_school uuid;
  old_school_district uuid;
  new_school_district uuid;
  record_district uuid;
  old_student uuid;
  new_student uuid;
  new_student_district uuid;
BEGIN
  -- Rule 1: district ownership.
  IF new_row ? 'district_id'
     AND (old_row ->> 'district_id') IS DISTINCT FROM (new_row ->> 'district_id') THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = format('record_tenancy: %I.district_id is immutable', TG_TABLE_NAME);
  END IF;

  -- Rule 2: campus ownership.
  IF new_row ? 'school_id'
     AND (old_row ->> 'school_id') IS DISTINCT FROM (new_row ->> 'school_id') THEN
    old_school := (old_row ->> 'school_id')::uuid;
    new_school := (new_row ->> 'school_id')::uuid;

    IF old_school IS NOT NULL THEN
      SELECT s.district_id INTO old_school_district
      FROM public.schools s WHERE s.id = old_school;
    END IF;
    IF new_school IS NOT NULL THEN
      SELECT s.district_id INTO new_school_district
      FROM public.schools s WHERE s.id = new_school;
    END IF;

    -- ON DELETE SET NULL from a campus that has just been deleted.
    IF new_school IS NULL AND old_school IS NOT NULL AND old_school_district IS NULL THEN
      RETURN NEW;
    END IF;

    IF old_school_district IS NULL OR new_school_district IS NULL THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = format('record_tenancy: %I.school_id change rejected; campus or district could not be resolved', TG_TABLE_NAME);
    ELSIF old_school_district <> new_school_district THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = format('record_tenancy: %I cannot move between districts', TG_TABLE_NAME);
    ELSE
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = format('record_tenancy: %I campus transfers require the audited transfer workflow', TG_TABLE_NAME);
    END IF;
  END IF;

  -- Rule 3: student re-pointing stays inside the record's district.
  IF new_row ? 'student_id'
     AND (old_row ->> 'student_id') IS DISTINCT FROM (new_row ->> 'student_id') THEN
    old_student := (old_row ->> 'student_id')::uuid;
    new_student := (new_row ->> 'student_id')::uuid;

    IF new_student IS NOT NULL THEN
      SELECT sch.district_id INTO new_student_district
      FROM public.students st
      JOIN public.schools sch ON sch.id = st.school_id
      WHERE st.id = new_student;

      IF new_row ? 'school_id' THEN
        SELECT s.district_id INTO record_district
        FROM public.schools s WHERE s.id = (new_row ->> 'school_id')::uuid;
      ELSIF old_student IS NOT NULL THEN
        SELECT sch.district_id INTO record_district
        FROM public.students st
        JOIN public.schools sch ON sch.id = st.school_id
        WHERE st.id = old_student;
      END IF;

      IF new_student_district IS NULL OR record_district IS NULL THEN
        RAISE EXCEPTION USING
          ERRCODE = '42501',
          MESSAGE = format('record_tenancy: %I.student_id change rejected; student or district could not be resolved', TG_TABLE_NAME);
      ELSIF new_student_district <> record_district THEN
        RAISE EXCEPTION USING
          ERRCODE = '42501',
          MESSAGE = format('record_tenancy: %I.student_id cannot point to another district', TG_TABLE_NAME);
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Trigger functions do not need EXECUTE grants to fire; keep clients out.
REVOKE ALL ON FUNCTION private.enforce_record_tenancy() FROM PUBLIC, anon, authenticated;

DO $attach$
DECLARE
  t text;
  expected int := 0;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname <> 'schools' -- protected by prevent_school_district_transfer (C-01)
      AND EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = c.oid
          AND a.attname IN ('school_id', 'district_id')
          AND NOT a.attisdropped
      )
    ORDER BY c.relname
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS zz_enforce_record_tenancy ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER zz_enforce_record_tenancy BEFORE UPDATE ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION private.enforce_record_tenancy()', t);
    expected := expected + 1;
  END LOOP;

  -- 26 school-scoped tables + district_module_entitlements +
  -- district_ai_assistant_settings. Fail the migration if the schema drifted
  -- so that a table would silently go unprotected or be added unreviewed.
  IF expected <> 28 THEN
    RAISE EXCEPTION 'N-1: expected 28 tenant-scoped tables, found %; review the inventory before applying', expected;
  END IF;
END;
$attach$;
