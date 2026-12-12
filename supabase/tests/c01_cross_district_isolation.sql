-- C-01 regression tests: two isolated fictional districts, no student data.
-- Run only on a disposable local database with psql; CI rebuilds the full migration chain first.
-- All fixtures are rolled back; this file must never be run against production.

BEGIN;

DO $setup$
DECLARE
  district_a uuid := 'a1000000-0000-4000-8000-000000000001';
  district_b uuid := 'b2000000-0000-4000-8000-000000000002';
  school_a uuid := 'a1000000-0000-4000-8000-000000000011';
  school_b uuid := 'b2000000-0000-4000-8000-000000000022';
  school_c uuid := 'a1000000-0000-4000-8000-000000000033';
  district_admin_a uuid := 'a1000000-0000-4000-8000-000000000101';
  district_admin_b uuid := 'b2000000-0000-4000-8000-000000000111';
  school_admin_a uuid := 'a1000000-0000-4000-8000-000000000102';
  staff_user uuid := 'a1000000-0000-4000-8000-000000000103';
BEGIN
  INSERT INTO public.districts (id, name, slug)
  VALUES
    (district_a, 'C01 Test District A', 'c01-test-district-a'),
    (district_b, 'C01 Test District B', 'c01-test-district-b');

  INSERT INTO public.schools (id, district_id, name)
  VALUES
    (school_a, district_a, 'C01 Test Campus A'),
    (school_b, district_b, 'C01 Test Campus B'),
    (school_c, district_a, 'C01 Test Campus C');

  INSERT INTO auth.users
    (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
  VALUES
    (district_admin_a, 'authenticated', 'authenticated', 'c01-district-admin-a@example.test', '', now(), now(), now()),
    (district_admin_b, 'authenticated', 'authenticated', 'c01-district-admin-b@example.test', '', now(), now(), now()),
    (school_admin_a, 'authenticated', 'authenticated', 'c01-school-admin-a@example.test', '', now(), now(), now()),
    (staff_user, 'authenticated', 'authenticated', 'c01-staff@example.test', '', now(), now(), now()),
    ('a1000000-0000-4000-8000-000000000104', 'authenticated', 'authenticated', 'c01-teacher@example.test', '', now(), now(), now()),
    ('a1000000-0000-4000-8000-000000000105', 'authenticated', 'authenticated', 'c01-unknown-module@example.test', '', now(), now(), now()),
    ('a1000000-0000-4000-8000-000000000106', 'authenticated', 'authenticated', 'c01-new-campus-admin@example.test', '', now(), now(), now()),
    ('a1000000-0000-4000-8000-000000000107', 'authenticated', 'authenticated', 'c01-new-district-admin@example.test', '', now(), now(), now()),
    ('a1000000-0000-4000-8000-000000000108', 'authenticated', 'authenticated', 'c01-invalid-admin-scope-a@example.test', '', now(), now(), now()),
    ('a1000000-0000-4000-8000-000000000109', 'authenticated', 'authenticated', 'c01-invalid-admin-scope-b@example.test', '', now(), now(), now());

  INSERT INTO public.user_memberships
    (user_id, district_id, school_id, role, enabled_modules, is_active)
  VALUES
    (district_admin_a, district_a, NULL, 'district_admin', ARRAY[]::text[], true),
    (district_admin_b, district_b, NULL, 'district_admin', ARRAY[]::text[], true),
    (school_admin_a, district_a, school_a, 'school_admin', ARRAY[]::text[], true);

  -- N-2: admins may only add memberships for people who already belong to the
  -- district (new people join by accepting an invitation; see
  -- c01_membership_invitations.sql). These baseline rows stand in for
  -- previously accepted invitations so the assertions below still exercise
  -- the role, module and district rules rather than the consent rule.
  INSERT INTO public.user_memberships
    (user_id, district_id, school_id, role, enabled_modules, is_active)
  VALUES
    (staff_user, district_a, school_a, 'viewer', ARRAY[]::text[], true),
    ('a1000000-0000-4000-8000-000000000104', district_a, school_a, 'viewer', ARRAY[]::text[], true),
    ('a1000000-0000-4000-8000-000000000105', district_a, school_a, 'viewer', ARRAY[]::text[], true),
    ('a1000000-0000-4000-8000-000000000106', district_a, school_a, 'viewer', ARRAY[]::text[], true),
    ('a1000000-0000-4000-8000-000000000107', district_a, school_a, 'viewer', ARRAY[]::text[], true);

  INSERT INTO public.district_module_entitlements
    (district_id, module_key, is_enabled, entitlement_source)
  VALUES
    (district_a, 'student_management', true, 'manual'),
    (district_a, 'case_management', true, 'manual'),
    (district_b, 'student_management', true, 'manual'),
    (district_b, 'case_management', true, 'manual');

  INSERT INTO public.case_managers (id, school_id, name)
  VALUES
    ('a1000000-0000-4000-8000-000000000301', school_a, 'Synthetic Case Manager A'),
    ('b2000000-0000-4000-8000-000000000302', school_b, 'Synthetic Case Manager B'),
    ('a1000000-0000-4000-8000-000000000303', school_c, 'Synthetic Case Manager C');

  INSERT INTO public.students (id, school_id, name, grade_level, case_manager_id)
  VALUES
    ('a1000000-0000-4000-8000-000000000201', school_a, 'Synthetic Student A', '8', 'a1000000-0000-4000-8000-000000000301'),
    ('b2000000-0000-4000-8000-000000000202', school_b, 'Synthetic Student B', '8', 'b2000000-0000-4000-8000-000000000302'),
    ('a1000000-0000-4000-8000-000000000203', school_c, 'Synthetic Student C', '8', 'a1000000-0000-4000-8000-000000000303');

  INSERT INTO public.goals (id, school_id, student_id, goal_description)
  VALUES
    ('a1000000-0000-4000-8000-000000000401', school_a, 'a1000000-0000-4000-8000-000000000201', 'Synthetic goal A'),
    ('b2000000-0000-4000-8000-000000000402', school_b, 'b2000000-0000-4000-8000-000000000202', 'Synthetic goal B'),
    ('a1000000-0000-4000-8000-000000000403', school_c, 'a1000000-0000-4000-8000-000000000203', 'Synthetic goal C');

  INSERT INTO public.weekly_progress
    (id, school_id, student_id, case_manager_id, progress_notes)
  VALUES
    ('a1000000-0000-4000-8000-000000000501', school_a, 'a1000000-0000-4000-8000-000000000201', 'a1000000-0000-4000-8000-000000000301', 'Synthetic progress A'),
    ('b2000000-0000-4000-8000-000000000502', school_b, 'b2000000-0000-4000-8000-000000000202', 'b2000000-0000-4000-8000-000000000302', 'Synthetic progress B'),
    ('a1000000-0000-4000-8000-000000000503', school_c, 'a1000000-0000-4000-8000-000000000203', 'a1000000-0000-4000-8000-000000000303', 'Synthetic progress C');

  INSERT INTO public.meetings
    (id, school_id, student_id, case_manager_id, owner_user_id, title, starts_at, ends_at)
  VALUES
    ('a1000000-0000-4000-8000-000000000601', school_a, 'a1000000-0000-4000-8000-000000000201', 'a1000000-0000-4000-8000-000000000301', district_admin_a, 'Synthetic meeting A', now(), now() + interval '30 minutes'),
    ('b2000000-0000-4000-8000-000000000602', school_b, 'b2000000-0000-4000-8000-000000000202', 'b2000000-0000-4000-8000-000000000302', district_admin_a, 'Synthetic meeting B', now(), now() + interval '30 minutes'),
    ('a1000000-0000-4000-8000-000000000603', school_c, 'a1000000-0000-4000-8000-000000000203', 'a1000000-0000-4000-8000-000000000303', district_admin_a, 'Synthetic meeting C', now(), now() + interval '30 minutes');
END;
$setup$;

-- Cross-campus case-manager references must fail even for privileged SQL
-- writers. The student and case manager IDs are valid individually; only the
-- campus relationship is invalid.
DO $case_manager_scope_test$
BEGIN
  BEGIN
    INSERT INTO public.students (id, school_id, name, grade_level, case_manager_id)
    VALUES (
      'a1000000-0000-4000-8000-000000000204',
      'a1000000-0000-4000-8000-000000000011',
      'Synthetic Invalid Student',
      '8',
      'b2000000-0000-4000-8000-000000000302'
    );
    RAISE EXCEPTION 'C01 FAIL: student accepted a case manager from another campus';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.weekly_progress
      (id, school_id, student_id, case_manager_id, progress_notes)
    VALUES (
      'a1000000-0000-4000-8000-000000000504',
      'a1000000-0000-4000-8000-000000000011',
      'a1000000-0000-4000-8000-000000000201',
      'b2000000-0000-4000-8000-000000000302',
      'Synthetic invalid cross-campus case manager'
    );
    RAISE EXCEPTION 'C01 FAIL: progress accepted a case manager from another campus';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.meetings
      (id, school_id, student_id, case_manager_id, owner_user_id, title, starts_at, ends_at)
    VALUES (
      'a1000000-0000-4000-8000-000000000604',
      'a1000000-0000-4000-8000-000000000011',
      'a1000000-0000-4000-8000-000000000201',
      'b2000000-0000-4000-8000-000000000302',
      'a1000000-0000-4000-8000-000000000101',
      'Synthetic invalid cross-campus meeting',
      now(),
      now() + interval '30 minutes'
    );
    RAISE EXCEPTION 'C01 FAIL: meeting accepted a case manager from another campus';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
  
  BEGIN
    INSERT INTO public.data_entry_assignments
      (id, school_id, student_id, case_manager_id, is_active)
    VALUES (
      'a1000000-0000-4000-8000-000000000701',
      'a1000000-0000-4000-8000-000000000011',
      'a1000000-0000-4000-8000-000000000201',
      'b2000000-0000-4000-8000-000000000302',
      true
    );
    RAISE EXCEPTION 'C01 FAIL: data-entry assignment accepted a case manager from another campus';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
END;
$case_manager_scope_test$;

-- Invalid administrator role/scope combinations must fail at the schema layer.
DO $admin_scope_constraint_tests$
BEGIN
  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000108',
       'a1000000-0000-4000-8000-000000000001',
       'a1000000-0000-4000-8000-000000000011',
       'district_admin',
       ARRAY[]::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: district_admin membership accepted a campus scope';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000109',
       'a1000000-0000-4000-8000-000000000001',
       NULL,
       'school_admin',
       ARRAY[]::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: school_admin membership accepted district-wide scope';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END;
$admin_scope_constraint_tests$;

-- Run this integrity assertion as the migration/test owner (postgres), not as
-- an authenticated district admin. RLS should reject unauthorized writes first;
-- this separate check proves the composite FK independently rejects a forged
-- district/campus pair even for a privileged database writer.
DO $membership_composite_fk_test$
BEGIN
  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000103',
       'a1000000-0000-4000-8000-000000000001',
       'b2000000-0000-4000-8000-000000000022',
       'case_manager',
       ARRAY['case_management']::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: privileged writer created a mismatched district/campus membership';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
END;
$membership_composite_fk_test$;

-- Campus administrator A: campus A only, ordinary staff assignments only.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000102', true);
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-4000-8000-000000000102","role":"authenticated"}',
  true
);

DO $school_admin_tests$
DECLARE
  visible_students bigint;
  visible_goals bigint;
  visible_progress bigint;
  visible_meetings bigint;
  affected_rows integer;
BEGIN
  IF NOT private.is_school_admin('a1000000-0000-4000-8000-000000000011') THEN
    RAISE EXCEPTION 'C01 FAIL: campus administrator was not recognized at their own campus';
  END IF;

  IF private.is_school_admin('b2000000-0000-4000-8000-000000000022') THEN
    RAISE EXCEPTION 'C01 FAIL: campus administrator gained authority in District B';
  END IF;
  IF private.is_school_admin('a1000000-0000-4000-8000-000000000033') THEN
    RAISE EXCEPTION 'C01 FAIL: campus administrator gained authority at another campus in their own district';
  END IF;

  IF private.has_school_access('a1000000-0000-4000-8000-000000000033', NULL) THEN
    RAISE EXCEPTION 'C01 FAIL: campus administrator gained data access at another campus in their own district';
  END IF;

  IF NOT private.has_school_access('a1000000-0000-4000-8000-000000000011', NULL) THEN
    RAISE EXCEPTION 'C01 FAIL: campus administrator lost access to their own campus';
  END IF;

  IF private.has_school_access('b2000000-0000-4000-8000-000000000022', NULL) THEN
    RAISE EXCEPTION 'C01 FAIL: campus administrator gained cross-district campus access';
  END IF;

  SELECT count(*) INTO visible_students FROM public.students;
  IF visible_students <> 1 THEN
    RAISE EXCEPTION 'C01 FAIL: campus administrator saw % students; expected exactly 1', visible_students;
  END IF;

  SELECT count(*) INTO visible_goals FROM public.goals;
  SELECT count(*) INTO visible_progress FROM public.weekly_progress;
  SELECT count(*) INTO visible_meetings FROM public.meetings;
  IF visible_goals <> 1 OR visible_progress <> 1 OR visible_meetings <> 1 THEN
    RAISE EXCEPTION 'C01 FAIL: campus admin saw goals %, progress %, meetings %; expected one of each',
      visible_goals, visible_progress, visible_meetings;
  END IF;

  -- A campus administrator may provision an ordinary staff member on their campus.
  INSERT INTO public.user_memberships
    (user_id, district_id, school_id, role, enabled_modules, is_active)
  VALUES
    ('a1000000-0000-4000-8000-000000000103',
     'a1000000-0000-4000-8000-000000000001',
     'a1000000-0000-4000-8000-000000000011',
     'case_manager',
     ARRAY['case_management']::text[],
     true);

  -- Teacher/data-entry memberships retain the legacy module aliases used by
  -- the existing progress-entry authorization path.
  INSERT INTO public.user_memberships
    (user_id, district_id, school_id, role, enabled_modules, is_active)
  VALUES
    ('a1000000-0000-4000-8000-000000000104',
     'a1000000-0000-4000-8000-000000000001',
     'a1000000-0000-4000-8000-000000000011',
     'data_entry',
     ARRAY['student_data', 'data_entry', 'scheduler']::text[],
     true);

  IF NOT EXISTS (
    SELECT 1 FROM public.user_memberships
    WHERE user_id = 'a1000000-0000-4000-8000-000000000104'
      AND role = 'data_entry'
      AND enabled_modules @> ARRAY['student_data', 'data_entry', 'scheduler']::text[]
  ) THEN
    RAISE EXCEPTION 'C01 FAIL: valid teacher data-entry module aliases were not retained';
  END IF;

  -- Unknown module keys remain rejected rather than silently granted.
  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000105',
       'a1000000-0000-4000-8000-000000000001',
       'a1000000-0000-4000-8000-000000000011',
       'data_entry',
       ARRAY['unrecognized_privileged_module']::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: unrecognized module key was accepted';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- They cannot create a district administrator membership.
  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000103',
       'a1000000-0000-4000-8000-000000000001',
       NULL,
       'district_admin',
       ARRAY[]::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: campus administrator created a district administrator';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- They cannot grant a wildcard module permission to ordinary staff.
  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000103',
       'a1000000-0000-4000-8000-000000000001',
       'a1000000-0000-4000-8000-000000000011',
       'viewer',
       ARRAY['*']::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: campus administrator granted wildcard module access';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- They cannot provision a membership in another district.
  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000103',
       'b2000000-0000-4000-8000-000000000002',
       'b2000000-0000-4000-8000-000000000022',
       'case_manager',
       ARRAY['case_management']::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: campus administrator created a cross-district membership';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Campus ownership cannot be changed by an authenticated campus admin.
  BEGIN
    UPDATE public.schools
       SET district_id = 'b2000000-0000-4000-8000-000000000002'
     WHERE id = 'a1000000-0000-4000-8000-000000000011';
    GET DIAGNOSTICS affected_rows = ROW_COUNT;
    IF affected_rows <> 0 THEN
      RAISE EXCEPTION 'C01 FAIL: campus administrator transferred campus ownership';
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$school_admin_tests$;

RESET ROLE;

-- District administrator A: district A only, including every campus in A.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000101', true);
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-4000-8000-000000000101","role":"authenticated"}',
  true
);

DO $district_admin_tests$
DECLARE
  visible_students bigint;
  visible_goals bigint;
  visible_progress bigint;
  visible_meetings bigint;
  affected_rows integer;
BEGIN
  IF NOT private.is_district_admin('a1000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'C01 FAIL: district administrator was not recognized in their district';
  END IF;

  IF private.is_district_admin('b2000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'C01 FAIL: district administrator gained authority in District B';
  END IF;

  IF NOT private.is_school_admin('a1000000-0000-4000-8000-000000000011') THEN
    RAISE EXCEPTION 'C01 FAIL: district administrator lost campus administration in District A';
  END IF;
  IF NOT private.is_school_admin('a1000000-0000-4000-8000-000000000033') THEN
    RAISE EXCEPTION 'C01 FAIL: district administrator lost administration at a second campus in District A';
  END IF;

  IF NOT private.has_school_access('a1000000-0000-4000-8000-000000000033', NULL) THEN
    RAISE EXCEPTION 'C01 FAIL: district administrator lost data access at a second campus in District A';
  END IF;

  IF private.is_school_admin('b2000000-0000-4000-8000-000000000022') THEN
    RAISE EXCEPTION 'C01 FAIL: district administrator gained campus administration in District B';
  END IF;

  SELECT count(*) INTO visible_students FROM public.students;
  IF visible_students <> 2 THEN
    RAISE EXCEPTION 'C01 FAIL: District A administrator saw % students; expected exactly 2', visible_students;
  END IF;

  SELECT count(*) INTO visible_goals FROM public.goals;
  SELECT count(*) INTO visible_progress FROM public.weekly_progress;
  SELECT count(*) INTO visible_meetings FROM public.meetings;
  IF visible_goals <> 2 OR visible_progress <> 2 OR visible_meetings <> 2 THEN
    RAISE EXCEPTION 'C01 FAIL: District A admin saw goals %, progress %, meetings %; expected two of each',
      visible_goals, visible_progress, visible_meetings;
  END IF;

  -- District administrators retain the legitimate ability to provision
  -- campus-scoped school admins and district-scoped district admins.
  INSERT INTO public.user_memberships
    (user_id, district_id, school_id, role, enabled_modules, is_active)
  VALUES
    ('a1000000-0000-4000-8000-000000000106',
     'a1000000-0000-4000-8000-000000000001',
     'a1000000-0000-4000-8000-000000000011',
     'school_admin',
     ARRAY[]::text[],
     true),
    ('a1000000-0000-4000-8000-000000000107',
     'a1000000-0000-4000-8000-000000000001',
     NULL,
     'district_admin',
     ARRAY[]::text[],
     true);

  -- District A administrators cannot create a membership in District B.
  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000103',
       'b2000000-0000-4000-8000-000000000002',
       'b2000000-0000-4000-8000-000000000022',
       'case_manager',
       ARRAY['case_management']::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: District A administrator created a District B membership';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- RLS must reject a district admin's attempt to pair its district
  -- with another district's campus before the composite FK is evaluated.
  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000103',
       'a1000000-0000-4000-8000-000000000001',
       'b2000000-0000-4000-8000-000000000022',
       'case_manager',
       ARRAY['case_management']::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: RLS allowed a mismatched district/campus membership';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- District administrators cannot create district-wide school_admin roles.
  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000103',
       'a1000000-0000-4000-8000-000000000001',
       NULL,
       'school_admin',
       ARRAY[]::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: district-wide school_admin membership was accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- A membership's district cannot be rewritten to move its authority.
  BEGIN
    UPDATE public.user_memberships
       SET district_id = 'b2000000-0000-4000-8000-000000000002'
     WHERE user_id = 'a1000000-0000-4000-8000-000000000101'
       AND district_id = 'a1000000-0000-4000-8000-000000000001'
       AND role = 'district_admin';
    GET DIAGNOSTICS affected_rows = ROW_COUNT;
    IF affected_rows <> 0 THEN
      RAISE EXCEPTION 'C01 FAIL: district administrator reassigned a membership across districts';
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$district_admin_tests$;

RESET ROLE;

-- District administrator B must see only District B, proving isolation in
-- both directions rather than relying on a single tenant's policy path.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000111', true);
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"b2000000-0000-4000-8000-000000000111","role":"authenticated"}',
  true
);

DO $district_b_admin_tests$
DECLARE
  visible_students bigint;
  visible_goals bigint;
  visible_progress bigint;
  visible_meetings bigint;
  affected_rows integer;
BEGIN
  IF NOT private.is_district_admin('b2000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'C01 FAIL: District B administrator was not recognized in District B';
  END IF;

  IF private.is_district_admin('a1000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'C01 FAIL: District B administrator gained District A authority';
  END IF;

  IF NOT private.is_school_admin('b2000000-0000-4000-8000-000000000022') THEN
    RAISE EXCEPTION 'C01 FAIL: District B administrator lost campus administration in District B';
  END IF;

  IF private.is_school_admin('a1000000-0000-4000-8000-000000000011')
     OR private.is_school_admin('a1000000-0000-4000-8000-000000000033') THEN
    RAISE EXCEPTION 'C01 FAIL: District B administrator gained campus administration in District A';
  END IF;

  SELECT count(*) INTO visible_students FROM public.students;
  SELECT count(*) INTO visible_goals FROM public.goals;
  SELECT count(*) INTO visible_progress FROM public.weekly_progress;
  SELECT count(*) INTO visible_meetings FROM public.meetings;
  IF visible_students <> 1 OR visible_goals <> 1
     OR visible_progress <> 1 OR visible_meetings <> 1 THEN
    RAISE EXCEPTION 'C01 FAIL: District B admin saw students %, goals %, progress %, meetings %; expected one of each',
      visible_students, visible_goals, visible_progress, visible_meetings;
  END IF;

  BEGIN
    INSERT INTO public.user_memberships
      (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES
      ('a1000000-0000-4000-8000-000000000105',
       'a1000000-0000-4000-8000-000000000001',
       'a1000000-0000-4000-8000-000000000011',
       'data_entry',
       ARRAY['data_entry']::text[],
       true);
    RAISE EXCEPTION 'C01 FAIL: District B administrator created a District A membership';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE public.user_memberships
       SET district_id = 'a1000000-0000-4000-8000-000000000001'
     WHERE user_id = 'b2000000-0000-4000-8000-000000000111'
       AND district_id = 'b2000000-0000-4000-8000-000000000002'
       AND role = 'district_admin';
    GET DIAGNOSTICS affected_rows = ROW_COUNT;
    IF affected_rows <> 0 THEN
      RAISE EXCEPTION 'C01 FAIL: District B administrator reassigned membership into District A';
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$district_b_admin_tests$;

RESET ROLE;
ROLLBACK;
