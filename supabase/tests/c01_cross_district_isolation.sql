-- C-01 regression tests: two isolated fictional districts, no student data.
-- Run with: supabase test db
-- All fixtures are rolled back; this file must never be run against production.

BEGIN;

DO $setup$
DECLARE
  district_a uuid := 'a1000000-0000-4000-8000-000000000001';
  district_b uuid := 'b2000000-0000-4000-8000-000000000002';
  school_a uuid := 'a1000000-0000-4000-8000-000000000011';
  school_b uuid := 'b2000000-0000-4000-8000-000000000022';
  district_admin_a uuid := 'a1000000-0000-4000-8000-000000000101';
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
    (school_b, district_b, 'C01 Test Campus B');

  INSERT INTO auth.users
    (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
  VALUES
    (district_admin_a, 'authenticated', 'authenticated', 'c01-district-admin-a@example.test', '', now(), now(), now()),
    (school_admin_a, 'authenticated', 'authenticated', 'c01-school-admin-a@example.test', '', now(), now(), now()),
    (staff_user, 'authenticated', 'authenticated', 'c01-staff@example.test', '', now(), now(), now());

  INSERT INTO public.user_memberships
    (user_id, district_id, school_id, role, enabled_modules, is_active)
  VALUES
    (district_admin_a, district_a, NULL, 'district_admin', ARRAY[]::text[], true),
    (school_admin_a, district_a, school_a, 'school_admin', ARRAY[]::text[], true);

  INSERT INTO public.district_module_entitlements
    (district_id, module_key, is_enabled, entitlement_source)
  VALUES
    (district_a, 'student_management', true, 'manual'),
    (district_b, 'student_management', true, 'manual');

  INSERT INTO public.students (id, school_id, name, grade_level)
  VALUES
    ('a1000000-0000-4000-8000-000000000201', school_a, 'Synthetic Student A', '8'),
    ('b2000000-0000-4000-8000-000000000202', school_b, 'Synthetic Student B', '8');
END;
$setup$;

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
BEGIN
  IF NOT private.is_school_admin('a1000000-0000-4000-8000-000000000011') THEN
    RAISE EXCEPTION 'C01 FAIL: campus administrator was not recognized at their own campus';
  END IF;

  IF private.is_school_admin('b2000000-0000-4000-8000-000000000022') THEN
    RAISE EXCEPTION 'C01 FAIL: campus administrator gained authority in District B';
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
    RAISE EXCEPTION 'C01 FAIL: campus administrator transferred campus ownership';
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

  IF private.is_school_admin('b2000000-0000-4000-8000-000000000022') THEN
    RAISE EXCEPTION 'C01 FAIL: district administrator gained campus administration in District B';
  END IF;

  SELECT count(*) INTO visible_students FROM public.students;
  IF visible_students <> 1 THEN
    RAISE EXCEPTION 'C01 FAIL: district administrator saw % students; expected exactly 1', visible_students;
  END IF;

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

  -- A membership's district cannot be rewritten to move its authority.
  BEGIN
    UPDATE public.user_memberships
       SET district_id = 'b2000000-0000-4000-8000-000000000002'
     WHERE user_id = 'a1000000-0000-4000-8000-000000000101'
       AND district_id = 'a1000000-0000-4000-8000-000000000001'
       AND role = 'district_admin';
    RAISE EXCEPTION 'C01 FAIL: district administrator reassigned a membership across districts';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$district_admin_tests$;

RESET ROLE;
ROLLBACK;
