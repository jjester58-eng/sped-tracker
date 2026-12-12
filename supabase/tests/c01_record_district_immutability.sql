-- N-1 / N-3 regression tests: records can never change campus or district.
-- Fictional districts, campuses, people and students only. Run with psql on a
-- disposable local database after a clean migration rebuild. Everything rolls
-- back. Never run this file against a hosted project.

BEGIN;

-- Assertion helpers (session-local, dropped with the session).
CREATE FUNCTION pg_temp.expect_denied(p_label text, p_sql text, p_message_like text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE n bigint;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    IF p_message_like IS NOT NULL AND SQLERRM NOT LIKE p_message_like THEN
      RAISE EXCEPTION 'C01 FAIL: % was denied by the wrong control: %', p_label, SQLERRM;
    END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'C01 FAIL: % was allowed (% rows)', p_label, n;
END $f$;

CREATE FUNCTION pg_temp.expect_rows(p_label text, p_sql text, p_expected bigint)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE n bigint;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> p_expected THEN
    RAISE EXCEPTION 'C01 FAIL: % affected % rows; expected %', p_label, n, p_expected;
  END IF;
END $f$;

CREATE FUNCTION pg_temp.expect_count(p_label text, p_sql text, p_expected bigint)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE n bigint;
BEGIN
  EXECUTE 'SELECT count(*) FROM (' || p_sql || ') q' INTO n;
  IF n <> p_expected THEN
    RAISE EXCEPTION 'C01 FAIL: % returned %; expected %', p_label, n, p_expected;
  END IF;
END $f$;

CREATE FUNCTION pg_temp.act_as(p_user uuid)
RETURNS void LANGUAGE sql AS $f$
  SELECT set_config('request.jwt.claim.sub', p_user::text, true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$f$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Fixtures
--   District A: campuses A1, A2, A3 (A3 is empty: no people, no records)
--   District B: campus B1
-- ---------------------------------------------------------------------------
DO $setup$
BEGIN
  INSERT INTO public.districts (id, name, slug) VALUES
    ('c3a00000-0000-4000-8000-00000000000a', 'N1 Test District A', 'n1-test-district-a'),
    ('c3b00000-0000-4000-8000-00000000000b', 'N1 Test District B', 'n1-test-district-b');

  INSERT INTO public.schools (id, district_id, name) VALUES
    ('c3a00000-0000-4000-8000-0000000000a1', 'c3a00000-0000-4000-8000-00000000000a', 'N1 Campus A1'),
    ('c3a00000-0000-4000-8000-0000000000a2', 'c3a00000-0000-4000-8000-00000000000a', 'N1 Campus A2'),
    ('c3a00000-0000-4000-8000-0000000000a3', 'c3a00000-0000-4000-8000-00000000000a', 'N1 Campus A3 (empty)'),
    ('c3a00000-0000-4000-8000-0000000000a4', 'c3a00000-0000-4000-8000-00000000000a', 'N1 Campus A4 (to delete)'),
    ('c3b00000-0000-4000-8000-0000000000b1', 'c3b00000-0000-4000-8000-00000000000b', 'N1 Campus B1');

  INSERT INTO public.district_module_entitlements (district_id, module_key, is_enabled, entitlement_source)
  SELECT d, m, true, 'manual'
  FROM unnest(ARRAY['c3a00000-0000-4000-8000-00000000000a', 'c3b00000-0000-4000-8000-00000000000b']::uuid[]) d,
       unnest(ARRAY['student_management', 'scheduling', 'case_management', 'data_entry']) m;

  INSERT INTO public.platform_admin_allowlist (email, active) VALUES ('n1-platform@example.test', true);

  INSERT INTO auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at) VALUES
    ('c3000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'n1-shared-cm@example.test', '', now(), now(), now()),
    ('c3000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'n1-dual-admin@example.test', '', now(), now(), now()),
    ('c3000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'n1-platform@example.test', '', now(), now(), now()),
    ('c3000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'n1-teacher-a1@example.test', '', now(), now(), now()),
    ('c3000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'n1-scheduler-a1@example.test', '', now(), now(), now()),
    ('c3000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'n1-district-admin-b@example.test', '', now(), now(), now()),
    ('c3000000-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'n1-cm-a2@example.test', '', now(), now(), now());

  INSERT INTO public.user_memberships (id, user_id, district_id, school_id, role, enabled_modules, is_active) VALUES
    ('c3100000-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000001', 'c3a00000-0000-4000-8000-00000000000a', 'c3a00000-0000-4000-8000-0000000000a1', 'case_manager', ARRAY['case_management'], true),
    ('c3100000-0000-4000-8000-000000000002', 'c3000000-0000-4000-8000-000000000001', 'c3b00000-0000-4000-8000-00000000000b', 'c3b00000-0000-4000-8000-0000000000b1', 'case_manager', ARRAY['case_management'], true),
    ('c3100000-0000-4000-8000-000000000003', 'c3000000-0000-4000-8000-000000000002', 'c3a00000-0000-4000-8000-00000000000a', NULL, 'district_admin', ARRAY[]::text[], true),
    ('c3100000-0000-4000-8000-000000000004', 'c3000000-0000-4000-8000-000000000002', 'c3b00000-0000-4000-8000-00000000000b', NULL, 'district_admin', ARRAY[]::text[], true),
    ('c3100000-0000-4000-8000-000000000005', 'c3000000-0000-4000-8000-000000000004', 'c3a00000-0000-4000-8000-00000000000a', 'c3a00000-0000-4000-8000-0000000000a1', 'data_entry', ARRAY['student_data', 'data_entry'], true),
    ('c3100000-0000-4000-8000-000000000006', 'c3000000-0000-4000-8000-000000000005', 'c3a00000-0000-4000-8000-00000000000a', 'c3a00000-0000-4000-8000-0000000000a1', 'scheduler', ARRAY['scheduling', 'scheduler'], true),
    ('c3100000-0000-4000-8000-000000000007', 'c3000000-0000-4000-8000-000000000006', 'c3b00000-0000-4000-8000-00000000000b', NULL, 'district_admin', ARRAY[]::text[], true),
    ('c3100000-0000-4000-8000-000000000008', 'c3000000-0000-4000-8000-000000000007', 'c3a00000-0000-4000-8000-00000000000a', 'c3a00000-0000-4000-8000-0000000000a2', 'case_manager', ARRAY['case_management'], true);

  INSERT INTO public.case_managers (id, school_id, name, user_id) VALUES
    ('c3200000-0000-4000-8000-0000000000a1', 'c3a00000-0000-4000-8000-0000000000a1', 'Shared CM at A1', 'c3000000-0000-4000-8000-000000000001'),
    ('c3200000-0000-4000-8000-0000000000b1', 'c3b00000-0000-4000-8000-0000000000b1', 'Shared CM at B1', 'c3000000-0000-4000-8000-000000000001'),
    ('c3200000-0000-4000-8000-0000000000a2', 'c3a00000-0000-4000-8000-0000000000a2', 'CM at A2', 'c3000000-0000-4000-8000-000000000007');

  INSERT INTO public.data_entry_people (id, school_id, name, user_id) VALUES
    ('c3300000-0000-4000-8000-0000000000a1', 'c3a00000-0000-4000-8000-0000000000a1', 'Teacher A1', 'c3000000-0000-4000-8000-000000000004');

  INSERT INTO public.teachers (id, school_id, name) VALUES
    ('c3400000-0000-4000-8000-0000000000a1', 'c3a00000-0000-4000-8000-0000000000a1', 'Classroom Teacher A1');

  INSERT INTO public.students (id, school_id, name, grade_level, case_manager_id) VALUES
    ('c3500000-0000-4000-8000-0000000000a1', 'c3a00000-0000-4000-8000-0000000000a1', 'Fictional Student A1', '9', 'c3200000-0000-4000-8000-0000000000a1'),
    ('c3500000-0000-4000-8000-0000000000a5', 'c3a00000-0000-4000-8000-0000000000a1', 'Fictional Student A1b', '9', 'c3200000-0000-4000-8000-0000000000a1'),
    ('c3500000-0000-4000-8000-0000000000a2', 'c3a00000-0000-4000-8000-0000000000a2', 'Fictional Student A2', '9', 'c3200000-0000-4000-8000-0000000000a2'),
    ('c3500000-0000-4000-8000-0000000000a6', 'c3a00000-0000-4000-8000-0000000000a2', 'Fictional Student A2 no history', '9', NULL),
    ('c3500000-0000-4000-8000-0000000000b1', 'c3b00000-0000-4000-8000-0000000000b1', 'Fictional Student B1', '9', 'c3200000-0000-4000-8000-0000000000b1');

  INSERT INTO public.goals (id, school_id, student_id, goal_description) VALUES
    ('c3600000-0000-4000-8000-0000000000a1', 'c3a00000-0000-4000-8000-0000000000a1', 'c3500000-0000-4000-8000-0000000000a1', 'Fictional goal A1'),
    ('c3600000-0000-4000-8000-0000000000b1', 'c3b00000-0000-4000-8000-0000000000b1', 'c3500000-0000-4000-8000-0000000000b1', 'Fictional goal B1');

  INSERT INTO public.weekly_progress (id, school_id, student_id, case_manager_id, progress_notes) VALUES
    ('c3700000-0000-4000-8000-0000000000a1', 'c3a00000-0000-4000-8000-0000000000a1', 'c3500000-0000-4000-8000-0000000000a1', 'c3200000-0000-4000-8000-0000000000a1', 'Fictional note A1'),
    ('c3700000-0000-4000-8000-0000000000b1', 'c3b00000-0000-4000-8000-0000000000b1', 'c3500000-0000-4000-8000-0000000000b1', 'c3200000-0000-4000-8000-0000000000b1', 'Fictional note B1');

  INSERT INTO public.meetings (id, school_id, student_id, case_manager_id, owner_user_id, title, starts_at, ends_at) VALUES
    ('c3800000-0000-4000-8000-0000000000a1', 'c3a00000-0000-4000-8000-0000000000a1', 'c3500000-0000-4000-8000-0000000000a1', 'c3200000-0000-4000-8000-0000000000a1', 'c3000000-0000-4000-8000-000000000001', 'Fictional meeting A1', now(), now() + interval '30 minutes'),
    ('c3800000-0000-4000-8000-0000000000b1', 'c3b00000-0000-4000-8000-0000000000b1', 'c3500000-0000-4000-8000-0000000000b1', 'c3200000-0000-4000-8000-0000000000b1', 'c3000000-0000-4000-8000-000000000001', 'Fictional meeting B1', now(), now() + interval '30 minutes');

  INSERT INTO public.data_entry_assignments (id, school_id, data_entry_person_id, student_id, is_released) VALUES
    ('c3900000-0000-4000-8000-0000000000a1', 'c3a00000-0000-4000-8000-0000000000a1', 'c3300000-0000-4000-8000-0000000000a1', 'c3500000-0000-4000-8000-0000000000a1', true);

  INSERT INTO public.class_periods (school_id, name) VALUES ('c3a00000-0000-4000-8000-0000000000a1', 'N1 Period 1');

  INSERT INTO public.district_ai_usage (user_id, district_id, school_id, assistant_key, model) VALUES
    ('c3000000-0000-4000-8000-000000000002', 'c3a00000-0000-4000-8000-00000000000a', 'c3a00000-0000-4000-8000-0000000000a4', 'schedule', 'fictional-model');
END;
$setup$;

-- ---------------------------------------------------------------------------
-- 1. Case manager with memberships at A1 (District A) and B1 (District B)
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c3000000-0000-4000-8000-000000000001');

DO $shared_case_manager$
BEGIN
  -- Isolation still holds for reading: exactly one student per district.
  PERFORM pg_temp.expect_count('shared CM sees own A1 caseload', $$SELECT 1 FROM public.students WHERE school_id = 'c3a00000-0000-4000-8000-0000000000a1'$$, 2);
  PERFORM pg_temp.expect_count('shared CM sees own B1 caseload', $$SELECT 1 FROM public.students WHERE school_id = 'c3b00000-0000-4000-8000-0000000000b1'$$, 1);
  PERFORM pg_temp.expect_count('shared CM sees no A2 students', $$SELECT 1 FROM public.students WHERE school_id = 'c3a00000-0000-4000-8000-0000000000a2'$$, 0);

  PERFORM pg_temp.expect_denied('shared CM moves goal A1 -> B1',
    $$UPDATE public.goals SET school_id = 'c3b00000-0000-4000-8000-0000000000b1', student_id = 'c3500000-0000-4000-8000-0000000000b1' WHERE id = 'c3600000-0000-4000-8000-0000000000a1'$$,
    '%cannot move between districts%');
  PERFORM pg_temp.expect_denied('shared CM moves progress A1 -> B1',
    $$UPDATE public.weekly_progress SET school_id = 'c3b00000-0000-4000-8000-0000000000b1', student_id = 'c3500000-0000-4000-8000-0000000000b1', case_manager_id = 'c3200000-0000-4000-8000-0000000000b1' WHERE id = 'c3700000-0000-4000-8000-0000000000a1'$$,
    '%cannot move between districts%');
  PERFORM pg_temp.expect_denied('shared CM moves meeting A1 -> B1',
    $$UPDATE public.meetings SET school_id = 'c3b00000-0000-4000-8000-0000000000b1', student_id = 'c3500000-0000-4000-8000-0000000000b1', case_manager_id = 'c3200000-0000-4000-8000-0000000000b1' WHERE id = 'c3800000-0000-4000-8000-0000000000a1'$$,
    '%cannot move between districts%');
  PERFORM pg_temp.expect_denied('shared CM changes only goal school_id',
    $$UPDATE public.goals SET school_id = 'c3b00000-0000-4000-8000-0000000000b1' WHERE id = 'c3600000-0000-4000-8000-0000000000a1'$$,
    '%record_tenancy%');
  PERFORM pg_temp.expect_denied('shared CM changes only goal student_id to District B student',
    $$UPDATE public.goals SET student_id = 'c3500000-0000-4000-8000-0000000000b1' WHERE id = 'c3600000-0000-4000-8000-0000000000a1'$$,
    '%cannot point to another district%');
  PERFORM pg_temp.expect_denied('shared CM changes only meeting student_id to District B student',
    $$UPDATE public.meetings SET student_id = 'c3500000-0000-4000-8000-0000000000b1' WHERE id = 'c3800000-0000-4000-8000-0000000000a1'$$,
    '%cannot point to another district%');
  PERFORM pg_temp.expect_denied('shared CM moves B1 progress into A1',
    $$UPDATE public.weekly_progress SET school_id = 'c3a00000-0000-4000-8000-0000000000a1', student_id = 'c3500000-0000-4000-8000-0000000000a1', case_manager_id = 'c3200000-0000-4000-8000-0000000000a1' WHERE id = 'c3700000-0000-4000-8000-0000000000b1'$$,
    '%cannot move between districts%');

  -- Legitimate work still succeeds.
  PERFORM pg_temp.expect_rows('shared CM corrects own progress note text',
    $$UPDATE public.weekly_progress SET progress_notes = 'Corrected fictional note' WHERE id = 'c3700000-0000-4000-8000-0000000000a1'$$, 1);
END;
$shared_case_manager$;

RESET ROLE;

-- ---------------------------------------------------------------------------
-- 2. District administrator in BOTH districts (RLS allows both sides, so the
--    triggers are the only guard; these assertions fail if a trigger is removed)
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c3000000-0000-4000-8000-000000000002');

DO $dual_admin$
BEGIN
  PERFORM pg_temp.expect_denied('dual admin moves goal A1 -> B1',
    $$UPDATE public.goals SET school_id = 'c3b00000-0000-4000-8000-0000000000b1', student_id = 'c3500000-0000-4000-8000-0000000000b1' WHERE id = 'c3600000-0000-4000-8000-0000000000a1'$$,
    '%cannot move between districts%');
  PERFORM pg_temp.expect_denied('dual admin moves progress A1 -> B1',
    $$UPDATE public.weekly_progress SET school_id = 'c3b00000-0000-4000-8000-0000000000b1', student_id = 'c3500000-0000-4000-8000-0000000000b1', case_manager_id = 'c3200000-0000-4000-8000-0000000000b1' WHERE id = 'c3700000-0000-4000-8000-0000000000a1'$$,
    '%cannot move between districts%');
  PERFORM pg_temp.expect_denied('dual admin moves meeting A1 -> B1',
    $$UPDATE public.meetings SET school_id = 'c3b00000-0000-4000-8000-0000000000b1', student_id = 'c3500000-0000-4000-8000-0000000000b1', case_manager_id = 'c3200000-0000-4000-8000-0000000000b1' WHERE id = 'c3800000-0000-4000-8000-0000000000a1'$$,
    '%cannot move between districts%');
  PERFORM pg_temp.expect_denied('dual admin moves student without history A2 -> B1',
    $$UPDATE public.students SET school_id = 'c3b00000-0000-4000-8000-0000000000b1' WHERE id = 'c3500000-0000-4000-8000-0000000000a6'$$,
    '%students cannot move between districts%');
  PERFORM pg_temp.expect_denied('dual admin moves teacher A1 -> B1',
    $$UPDATE public.teachers SET school_id = 'c3b00000-0000-4000-8000-0000000000b1' WHERE id = 'c3400000-0000-4000-8000-0000000000a1'$$,
    '%teachers cannot move between districts%');
  PERFORM pg_temp.expect_denied('dual admin moves case manager A2 -> B1',
    $$UPDATE public.case_managers SET school_id = 'c3b00000-0000-4000-8000-0000000000b1' WHERE id = 'c3200000-0000-4000-8000-0000000000a2'$$,
    '%record_tenancy%');
  PERFORM pg_temp.expect_denied('dual admin moves data-entry person A1 -> B1',
    $$UPDATE public.data_entry_people SET school_id = 'c3b00000-0000-4000-8000-0000000000b1' WHERE id = 'c3300000-0000-4000-8000-0000000000a1'$$,
    '%record_tenancy%');
  PERFORM pg_temp.expect_denied('dual admin moves an A1 staff membership to campus B1 and district B',
    $$UPDATE public.user_memberships SET district_id = 'c3b00000-0000-4000-8000-00000000000b', school_id = 'c3b00000-0000-4000-8000-0000000000b1' WHERE id = 'c3100000-0000-4000-8000-000000000005'$$,
    'Membership district ownership is immutable%');
  PERFORM pg_temp.expect_denied('dual admin moves an A1 staff membership to district B as district-wide',
    $$UPDATE public.user_memberships SET district_id = 'c3b00000-0000-4000-8000-00000000000b', school_id = NULL, role = 'viewer' WHERE id = 'c3100000-0000-4000-8000-000000000005'$$,
    'Membership district ownership is immutable%');
  PERFORM pg_temp.expect_denied('dual admin moves an A1 staff membership to campus A2 (same district)',
    $$UPDATE public.user_memberships SET school_id = 'c3a00000-0000-4000-8000-0000000000a2' WHERE id = 'c3100000-0000-4000-8000-000000000005'$$,
    '%user_memberships campus transfers require the audited transfer workflow%');
  PERFORM pg_temp.expect_denied('dual admin hands a membership to another person',
    $$UPDATE public.user_memberships SET user_id = 'c3000000-0000-4000-8000-000000000006' WHERE id = 'c3100000-0000-4000-8000-000000000005'$$,
    'Membership user is immutable%');
  PERFORM pg_temp.expect_denied('dual admin moves empty campus A3 into District B',
    $$UPDATE public.schools SET district_id = 'c3b00000-0000-4000-8000-00000000000b' WHERE id = 'c3a00000-0000-4000-8000-0000000000a3'$$,
    'Campus district ownership is immutable%');
  PERFORM pg_temp.expect_denied('dual admin moves a District A entitlement to District B',
    $$UPDATE public.district_module_entitlements SET district_id = 'c3b00000-0000-4000-8000-00000000000b' WHERE district_id = 'c3a00000-0000-4000-8000-00000000000a' AND module_key = 'data_entry'$$,
    '%district_id is immutable%');
  PERFORM pg_temp.expect_denied('dual admin transfers a student between campuses in the same district',
    $$UPDATE public.students SET school_id = 'c3a00000-0000-4000-8000-0000000000a1' WHERE id = 'c3500000-0000-4000-8000-0000000000a6'$$,
    '%campus transfers require the audited transfer workflow%');

  -- Upsert / ON CONFLICT DO UPDATE paths.
  PERFORM pg_temp.expect_denied('dual admin upserts goal onto District B',
    $$INSERT INTO public.goals (id, school_id, student_id, goal_description)
      VALUES ('c3600000-0000-4000-8000-0000000000a1', 'c3b00000-0000-4000-8000-0000000000b1', 'c3500000-0000-4000-8000-0000000000b1', 'upsert')
      ON CONFLICT (id) DO UPDATE SET school_id = EXCLUDED.school_id, student_id = EXCLUDED.student_id$$,
    '%cannot move between districts%');
  PERFORM pg_temp.expect_denied('dual admin upserts student onto District B',
    $$INSERT INTO public.students (id, school_id, name)
      VALUES ('c3500000-0000-4000-8000-0000000000a6', 'c3b00000-0000-4000-8000-0000000000b1', 'upsert')
      ON CONFLICT (id) DO UPDATE SET school_id = EXCLUDED.school_id$$,
    '%cannot move between districts%');
  PERFORM pg_temp.expect_denied('dual admin upserts membership with a new district',
    $$INSERT INTO public.user_memberships (user_id, district_id, school_id, role, enabled_modules)
      VALUES ('c3000000-0000-4000-8000-000000000004', 'c3a00000-0000-4000-8000-00000000000a', 'c3a00000-0000-4000-8000-0000000000a1', 'data_entry', ARRAY['data_entry'])
      ON CONFLICT (user_id, school_id, role) WHERE school_id IS NOT NULL DO UPDATE SET district_id = 'c3b00000-0000-4000-8000-00000000000b'$$,
    'Membership district ownership is immutable%');

  -- Legitimate administrator edits still succeed.
  PERFORM pg_temp.expect_rows('dual admin corrects a goal to another student on the same campus',
    $$UPDATE public.goals SET student_id = 'c3500000-0000-4000-8000-0000000000a5' WHERE id = 'c3600000-0000-4000-8000-0000000000a1'$$, 1);
  PERFORM pg_temp.expect_rows('dual admin detaches a meeting from its student',
    $$UPDATE public.meetings SET student_id = NULL WHERE id = 'c3800000-0000-4000-8000-0000000000a1'$$, 1);
  PERFORM pg_temp.expect_rows('dual admin edits a student grade level',
    $$UPDATE public.students SET grade_level = '10' WHERE id = 'c3500000-0000-4000-8000-0000000000a2'$$, 1);
  PERFORM pg_temp.expect_rows('dual admin deactivates a staff membership',
    $$UPDATE public.user_memberships SET is_active = false WHERE id = 'c3100000-0000-4000-8000-000000000008'$$, 1);
END;
$dual_admin$;

RESET ROLE;

-- ---------------------------------------------------------------------------
-- 3. Platform administrator, service_role and the database owner are bound too
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c3000000-0000-4000-8000-000000000003');

DO $platform_admin$
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'C01 FAIL: fixture platform admin was not recognized';
  END IF;
  PERFORM pg_temp.expect_denied('platform admin moves goal A1 -> B1',
    $$UPDATE public.goals SET school_id = 'c3b00000-0000-4000-8000-0000000000b1', student_id = 'c3500000-0000-4000-8000-0000000000b1' WHERE id = 'c3600000-0000-4000-8000-0000000000a1'$$,
    '%cannot move between districts%');
  PERFORM pg_temp.expect_denied('platform admin moves student A2 -> B1',
    $$UPDATE public.students SET school_id = 'c3b00000-0000-4000-8000-0000000000b1' WHERE id = 'c3500000-0000-4000-8000-0000000000a6'$$,
    '%cannot move between districts%');
END;
$platform_admin$;

RESET ROLE;
SET LOCAL ROLE service_role;

DO $service_role$
BEGIN
  PERFORM pg_temp.expect_denied('service_role moves meeting B1 -> A1',
    $$UPDATE public.meetings SET school_id = 'c3a00000-0000-4000-8000-0000000000a1', student_id = NULL, case_manager_id = NULL WHERE id = 'c3800000-0000-4000-8000-0000000000b1'$$,
    '%cannot move between districts%');
END;
$service_role$;

RESET ROLE;

DO $owner$
BEGIN
  PERFORM pg_temp.expect_denied('database owner moves progress B1 -> A1',
    $$UPDATE public.weekly_progress SET school_id = 'c3a00000-0000-4000-8000-0000000000a1', student_id = 'c3500000-0000-4000-8000-0000000000a1', case_manager_id = 'c3200000-0000-4000-8000-0000000000a1' WHERE id = 'c3700000-0000-4000-8000-0000000000b1'$$,
    '%cannot move between districts%');

  -- ON DELETE SET NULL after a campus is deleted is the one allowed school_id change.
  PERFORM pg_temp.expect_rows('deleting an empty campus nulls AI usage school_id',
    $$DELETE FROM public.schools WHERE id = 'c3a00000-0000-4000-8000-0000000000a4'$$, 1);
  PERFORM pg_temp.expect_count('AI usage row kept with school_id NULL',
    $$SELECT 1 FROM public.district_ai_usage WHERE district_id = 'c3a00000-0000-4000-8000-00000000000a' AND school_id IS NULL$$, 1);
END;
$owner$;

-- ---------------------------------------------------------------------------
-- 4. Legitimate staff workflows (B-3 / C-06 regression)
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c3000000-0000-4000-8000-000000000004');

DO $teacher$
DECLARE v uuid;
BEGIN
  v := public.submit_weekly_progress('c3500000-0000-4000-8000-0000000000a1', 'Fictional progress from released teacher');
  IF v IS NULL THEN
    RAISE EXCEPTION 'C01 FAIL: released teacher could not submit progress';
  END IF;
  PERFORM pg_temp.expect_denied('teacher submits progress for an unassigned student',
    $$SELECT public.submit_weekly_progress('c3500000-0000-4000-8000-0000000000a5', 'x')$$);
  PERFORM pg_temp.expect_count('teacher sees assigned student in the directory view',
    $$SELECT 1 FROM public.scheduling_student_directory WHERE id = 'c3500000-0000-4000-8000-0000000000a1'$$, 1);
  PERFORM pg_temp.expect_count('teacher sees no District B students in the directory view',
    $$SELECT 1 FROM public.scheduling_student_directory WHERE school_id = 'c3b00000-0000-4000-8000-0000000000b1'$$, 0);
END;
$teacher$;

SELECT pg_temp.act_as('c3000000-0000-4000-8000-000000000005');
DO $scheduler$
BEGIN
  PERFORM pg_temp.expect_count('scheduler sees A1 class periods', $$SELECT 1 FROM public.class_periods WHERE school_id = 'c3a00000-0000-4000-8000-0000000000a1'$$, 1);
  PERFORM pg_temp.expect_count('scheduler sees no IEP goals', $$SELECT 1 FROM public.goals$$, 0);
END;
$scheduler$;

SELECT pg_temp.act_as('c3000000-0000-4000-8000-000000000006');
DO $district_b_admin$
BEGIN
  PERFORM pg_temp.expect_count('District B admin sees only District B students', $$SELECT 1 FROM public.students$$, 1);
  PERFORM pg_temp.expect_count('District B admin sees only District B goals', $$SELECT 1 FROM public.goals$$, 1);
END;
$district_b_admin$;

RESET ROLE;
ROLLBACK;
