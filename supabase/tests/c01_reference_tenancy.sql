-- R4-01 / R4-02 regression tests: every tenant-implying reference stays inside
-- its tenant, on INSERT and UPDATE, for authenticated users and service_role,
-- and deletes in one district can never reach, rewrite or be blocked by rows
-- of another district.
--
-- Fictional districts, campuses, people and students only. Run with psql on a
-- disposable local database after a clean migration rebuild. Everything rolls
-- back. Never run this file against a hosted project.
--
-- Every denial is matched to the exact constraint (or trigger message) that is
-- supposed to refuse it, so a test cannot pass because some unrelated control
-- happened to fire first.

BEGIN;

-- ---------------------------------------------------------------------------
-- Helpers (session-local)
-- ---------------------------------------------------------------------------
CREATE FUNCTION pg_temp.id(p_type text, p_campus text)
RETURNS uuid LANGUAGE sql IMMUTABLE AS $f$
  SELECT ('e5' || p_type || '0000-0000-4000-8000-0000000000' || p_campus)::uuid
$f$;

-- The statement must be refused by the named foreign key, and by nothing else.
CREATE FUNCTION pg_temp.expect_fk(p_label text, p_sql text, p_constraint text)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE n bigint;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN foreign_key_violation THEN
    IF SQLERRM NOT LIKE '%"' || p_constraint || '"%' THEN
      RAISE EXCEPTION 'C01 FAIL: % was refused by the wrong key: %', p_label, SQLERRM;
    END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'C01 FAIL: % was allowed (% rows)', p_label, n;
END $f$;

-- The statement must be refused with insufficient_privilege and a message like p_like.
CREATE FUNCTION pg_temp.expect_denied(p_label text, p_sql text, p_like text)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE n bigint;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE p_like THEN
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

CREATE FUNCTION pg_temp.expect_value(p_label text, p_sql text, p_expected text)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE v text;
BEGIN
  EXECUTE p_sql INTO v;
  IF v IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'C01 FAIL: % returned %; expected %', p_label, coalesce(v, '<null>'), coalesce(p_expected, '<null>');
  END IF;
END $f$;

CREATE FUNCTION pg_temp.act_as(p_user uuid)
RETURNS void LANGUAGE sql AS $f$
  SELECT set_config('request.jwt.claim.sub', p_user::text, true),
         set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$f$;

CREATE FUNCTION pg_temp.act_as_service()
RETURNS void LANGUAGE sql AS $f$
  SELECT set_config('request.jwt.claim.sub', '', true),
         set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
$f$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Fixtures
--   District A (da): campuses a1 and a2.  District B (db): campus b1.
--   Every campus gets one of each referenced object, all on its own campus.
--   Users: 1 = district admin of A and B (dual), 2 = case manager at a1 only,
--          3 = course-planning scheduler at a1 only, 4 = campus admin at a1,
--          5 = district admin of B only.
-- ---------------------------------------------------------------------------
DO $setup$
DECLARE
  c text;
  d text;
  yr constant text := '2026-2027';
BEGIN
  INSERT INTO public.districts (id, name, slug) VALUES
    (pg_temp.id('00', 'da'), 'R5 Fictional District A', 'r5-fictional-a'),
    (pg_temp.id('00', 'db'), 'R5 Fictional District B', 'r5-fictional-b');

  INSERT INTO public.district_module_entitlements (district_id, module_key, is_enabled, entitlement_source)
  SELECT dd, m, true, 'manual'
    FROM unnest(ARRAY[pg_temp.id('00', 'da'), pg_temp.id('00', 'db')]) dd,
         unnest(ARRAY['student_management', 'student_portal', 'scheduling', 'course_planning', 'case_management',
                      'inclusion', 'graduation_tracking', 'data_entry', 'reporting', 'ai_assistants']) m;

  INSERT INTO auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
  SELECT pg_temp.id('10', '0' || n), 'authenticated', 'authenticated', e, '', now(), now(), now()
    FROM (VALUES (1, 'r5-dual-admin@example.test'), (2, 'r5-cm-a1@example.test'), (3, 'r5-scheduler-a1@example.test'),
                 (4, 'r5-campus-admin-a1@example.test'), (5, 'r5-admin-b@example.test')) v(n, e);

  FOREACH c IN ARRAY ARRAY['a1', 'a2', 'b1'] LOOP
    d := CASE WHEN c LIKE 'a%' THEN 'da' ELSE 'db' END;

    INSERT INTO public.schools (id, district_id, name) VALUES (pg_temp.id('00', c), pg_temp.id('00', d), 'R5 Campus ' || upper(c));
    INSERT INTO public.class_periods (id, school_id, name) VALUES (pg_temp.id('41', c), pg_temp.id('00', c), 'R5 Period 1');
    INSERT INTO public.teachers (id, school_id, name) VALUES
      (pg_temp.id('31', c), pg_temp.id('00', c), 'Lead teacher ' || c),
      (pg_temp.id('32', c), pg_temp.id('00', c), 'Support teacher ' || c),
      (pg_temp.id('34', c), pg_temp.id('00', c), 'Spare teacher ' || c);
    INSERT INTO public.data_entry_people (id, school_id, name) VALUES (pg_temp.id('33', c), pg_temp.id('00', c), 'Data entry ' || c);
    INSERT INTO public.case_managers (id, school_id, name) VALUES (pg_temp.id('30', c), pg_temp.id('00', c), 'Case manager ' || c);
    INSERT INTO public.students (id, school_id, name, grade_level, case_manager_id) VALUES
      (pg_temp.id('40', c), pg_temp.id('00', c), 'Fictional student ' || c, '10', pg_temp.id('30', c));
    INSERT INTO public.classes (id, school_id, class_name, class_period_id, data_entry_person_id) VALUES
      (pg_temp.id('42', c), pg_temp.id('00', c), 'R5 English ' || c, pg_temp.id('41', c), pg_temp.id('33', c));
    INSERT INTO public.goals (id, school_id, student_id, goal_description, class_id) VALUES
      (pg_temp.id('43', c), pg_temp.id('00', c), pg_temp.id('40', c), 'Fictional goal ' || c, pg_temp.id('42', c));
    INSERT INTO public.weekly_progress (id, school_id, student_id, case_manager_id, progress_notes, goal_id, class_id, entered_by_id) VALUES
      (pg_temp.id('44', c), pg_temp.id('00', c), pg_temp.id('40', c), pg_temp.id('30', c), 'Fictional progress ' || c,
       pg_temp.id('43', c), pg_temp.id('42', c), pg_temp.id('33', c));
    INSERT INTO public.data_entry_assignments (id, school_id, data_entry_person_id, student_id, class_id, is_released) VALUES
      (pg_temp.id('45', c), pg_temp.id('00', c), pg_temp.id('33', c), pg_temp.id('40', c), pg_temp.id('42', c), true);
    INSERT INTO public.master_schedule_entries (id, school_id, teacher_id, class_period_id, school_year, entry_type, course_name, room) VALUES
      (pg_temp.id('50', c), pg_temp.id('00', c), pg_temp.id('31', c), pg_temp.id('41', c), yr, 'teaching', 'R5 English', '1' || c);
    INSERT INTO public.inclusion_assignments (id, school_id, schedule_entry_id, inclusion_teacher_id, class_period_id, school_year) VALUES
      (pg_temp.id('51', c), pg_temp.id('00', c), pg_temp.id('50', c), pg_temp.id('32', c), pg_temp.id('41', c), yr);
    INSERT INTO public.course_offerings (id, school_id, school_year, course_name) VALUES
      (pg_temp.id('52', c), pg_temp.id('00', c), '2027-2028', 'R5 Biology');
    INSERT INTO public.course_selection_windows (id, school_id, school_year) VALUES
      (pg_temp.id('53', c), pg_temp.id('00', c), '2027-2028');
    INSERT INTO public.student_course_requests (id, school_id, student_id, window_id) VALUES
      (pg_temp.id('54', c), pg_temp.id('00', c), pg_temp.id('40', c), pg_temp.id('53', c));
    INSERT INTO public.student_course_request_items (id, school_id, request_id, course_offering_id) VALUES
      (pg_temp.id('55', c), pg_temp.id('00', c), pg_temp.id('54', c), pg_temp.id('52', c));
    INSERT INTO public.student_schedule_entries (id, school_id, student_id, course_name, school_year, class_period_id,
                                                 course_offering_id, master_schedule_entry_id, teacher_id) VALUES
      (pg_temp.id('56', c), pg_temp.id('00', c), pg_temp.id('40', c), 'R5 English', yr, pg_temp.id('41', c),
       pg_temp.id('52', c), pg_temp.id('50', c), pg_temp.id('31', c));
    INSERT INTO public.graduation_plans (id, school_id, plan_code, plan_name) VALUES
      (pg_temp.id('60', c), pg_temp.id('00', c), 'R5FHSP', 'R5 Foundation ' || c);
    INSERT INTO public.graduation_requirements (id, graduation_plan_id, school_id, subject_area, requirement_name) VALUES
      (pg_temp.id('61', c), pg_temp.id('60', c), pg_temp.id('00', c), 'English', 'English I-IV');
    INSERT INTO public.student_graduation_progress (id, school_id, student_id, school_year, graduation_plan_id) VALUES
      (pg_temp.id('62', c), pg_temp.id('00', c), pg_temp.id('40', c), yr, pg_temp.id('60', c));
    INSERT INTO public.student_course_history (id, school_id, student_id, school_year, course_name, completion_status) VALUES
      (pg_temp.id('63', c), pg_temp.id('00', c), pg_temp.id('40', c), '2025-2026', 'R5 Algebra I', 'failed');
    INSERT INTO public.student_course_history (id, school_id, student_id, school_year, course_name, completion_status, repeat_of) VALUES
      (pg_temp.id('64', c), pg_temp.id('00', c), pg_temp.id('40', c), yr, 'R5 Algebra I', 'in_progress', pg_temp.id('63', c));
    INSERT INTO public.student_enrollments (id, school_id, student_id, school_year, grade_level, enrollment_status) VALUES
      (pg_temp.id('65', c), pg_temp.id('00', c), pg_temp.id('40', c), '2025-2026', '9', 'withdrawn');
    INSERT INTO public.student_enrollments (id, school_id, student_id, school_year, grade_level, reentry_of) VALUES
      (pg_temp.id('66', c), pg_temp.id('00', c), pg_temp.id('40', c), yr, '10', pg_temp.id('65', c));
    INSERT INTO public.district_ai_usage (id, user_id, district_id, school_id, assistant_key, model) VALUES
      (pg_temp.id('70', c), pg_temp.id('10', '01'), pg_temp.id('00', d), pg_temp.id('00', c), 'schedule', 'fictional-model');
  END LOOP;

  -- Spare B objects nobody in B uses (deletion-blocking probes).
  INSERT INTO public.teachers (id, school_id, name) VALUES (pg_temp.id('35', 'b1'), pg_temp.id('00', 'b1'), 'Unused teacher b1');
  INSERT INTO public.class_periods (id, school_id, name) VALUES (pg_temp.id('46', 'b1'), pg_temp.id('00', 'b1'), 'Unused period b1');

  INSERT INTO public.user_memberships (id, user_id, district_id, school_id, role, enabled_modules, is_active) VALUES
    (pg_temp.id('20', '01'), pg_temp.id('10', '01'), pg_temp.id('00', 'da'), NULL, 'district_admin', '{}', true),
    (pg_temp.id('20', '02'), pg_temp.id('10', '01'), pg_temp.id('00', 'db'), NULL, 'district_admin', '{}', true),
    (pg_temp.id('20', '03'), pg_temp.id('10', '02'), pg_temp.id('00', 'da'), pg_temp.id('00', 'a1'), 'case_manager', '{case_management,student_data}', true),
    (pg_temp.id('20', '04'), pg_temp.id('10', '03'), pg_temp.id('00', 'da'), pg_temp.id('00', 'a1'), 'scheduler', '{course_planning,scheduling,scheduler}', true),
    (pg_temp.id('20', '05'), pg_temp.id('10', '04'), pg_temp.id('00', 'da'), pg_temp.id('00', 'a1'), 'school_admin', '{scheduling,course_planning,inclusion,graduation_tracking,student_management,case_management,data_entry}', true),
    (pg_temp.id('20', '06'), pg_temp.id('10', '05'), pg_temp.id('00', 'db'), NULL, 'district_admin', '{}', true),
    (pg_temp.id('20', '07'), pg_temp.id('10', '02'), pg_temp.id('00', 'da'), pg_temp.id('00', 'a2'), 'viewer', '{}', true);

  UPDATE public.case_managers SET user_id = pg_temp.id('10', '02') WHERE id = pg_temp.id('30', 'a1');

  -- One accepted invitation per campus, linked to a membership on that campus.
  INSERT INTO public.district_invitations (id, district_id, school_id, role, enabled_modules, invited_email) VALUES
    (pg_temp.id('71', 'a1'), pg_temp.id('00', 'da'), pg_temp.id('00', 'a1'), 'case_manager', '{case_management}', 'r5-cm-a1@example.test');
  UPDATE public.district_invitations
     SET status = 'accepted', accepted_by = pg_temp.id('10', '02'), accepted_at = now(), membership_id = pg_temp.id('20', '03')
   WHERE id = pg_temp.id('71', 'a1');
  -- A district-level invitation (no campus): only the district key applies.
  INSERT INTO public.district_invitations (id, district_id, school_id, role, enabled_modules, invited_email) VALUES
    (pg_temp.id('72', 'da'), pg_temp.id('00', 'da'), NULL, 'district_admin', '{}', 'r5-dual-admin@example.test');
  UPDATE public.district_invitations
     SET status = 'accepted', accepted_by = pg_temp.id('10', '01'), accepted_at = now(), membership_id = pg_temp.id('20', '01')
   WHERE id = pg_temp.id('72', 'da');
END
$setup$;

-- ---------------------------------------------------------------------------
-- 1. R4-01: graduation requirements cannot move between plans of different
--    campuses or districts (attack from the Round 4 report).
-- ---------------------------------------------------------------------------
SELECT pg_temp.act_as(pg_temp.id('10', '01'));
SET LOCAL ROLE authenticated;

SELECT pg_temp.expect_fk('R4-01 dual admin re-points an A requirement to a B plan (cross-district)',
  $$UPDATE public.graduation_requirements SET graduation_plan_id = pg_temp.id('60', 'b1') WHERE id = pg_temp.id('61', 'a1')$$,
  'graduation_requirements_plan_school_fkey');
SELECT pg_temp.expect_fk('R4-01 dual admin re-points an A1 requirement to an A2 plan (cross-campus)',
  $$UPDATE public.graduation_requirements SET graduation_plan_id = pg_temp.id('60', 'a2') WHERE id = pg_temp.id('61', 'a1')$$,
  'graduation_requirements_plan_school_fkey');
SELECT pg_temp.expect_denied('R4-01 dual admin moves requirement and its school_id to B together',
  $$UPDATE public.graduation_requirements SET graduation_plan_id = pg_temp.id('60', 'b1'), school_id = pg_temp.id('00', 'b1') WHERE id = pg_temp.id('61', 'a1')$$,
  'record_tenancy: graduation_requirements cannot move between districts%');
SELECT pg_temp.expect_fk('R4-01 dual admin inserts a requirement claiming campus A1 on a B plan',
  $$INSERT INTO public.graduation_requirements (graduation_plan_id, school_id, subject_area, requirement_name)
    VALUES (pg_temp.id('60', 'b1'), pg_temp.id('00', 'a1'), 'Math', 'Smuggled')$$,
  'graduation_requirements_plan_school_fkey');
-- Positive control: a normal requirement insert (no school_id) still works.
DO $compat$
BEGIN
  INSERT INTO public.graduation_requirements (graduation_plan_id, subject_area, requirement_name)
  VALUES (pg_temp.id('60', 'a1'), 'Math', 'Algebra I');
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'C01 FAIL: R4-01 requirement insert without school_id (existing callers) failed: %', SQLERRM;
END
$compat$;
SELECT pg_temp.expect_value('R4-01 new requirement got campus A1',
  $$SELECT school_id::text FROM public.graduation_requirements WHERE requirement_name = 'Algebra I' AND graduation_plan_id = pg_temp.id('60', 'a1')$$,
  pg_temp.id('00', 'a1')::text);
SELECT pg_temp.expect_rows('R4-01 dual admin edits an A1 requirement in place',
  $$UPDATE public.graduation_requirements SET requirement_name = 'English I-IV (edited)' WHERE id = pg_temp.id('61', 'a1')$$, 1);

RESET ROLE;

-- ---------------------------------------------------------------------------
-- 2. R4-02 attacks from the Round 4 report, as ordinary single-district users.
-- ---------------------------------------------------------------------------
SELECT pg_temp.act_as(pg_temp.id('10', '02'));   -- case manager at A1 only
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_fk('A1 case manager points progress at a District B goal',
  $$UPDATE public.weekly_progress SET goal_id = pg_temp.id('43', 'b1') WHERE id = pg_temp.id('44', 'a1')$$,
  'weekly_progress_goal_school_fkey');
SELECT pg_temp.expect_fk('A1 case manager points a goal at a District B class',
  $$UPDATE public.goals SET class_id = pg_temp.id('42', 'b1') WHERE id = pg_temp.id('43', 'a1')$$,
  'goals_class_school_fkey');
SELECT pg_temp.expect_fk('A1 case manager inserts a goal linked to a District B class',
  $$INSERT INTO public.goals (school_id, student_id, goal_description, class_id)
    VALUES (pg_temp.id('00', 'a1'), pg_temp.id('40', 'a1'), 'Smuggled goal', pg_temp.id('42', 'b1'))$$,
  'goals_class_school_fkey');
-- Positive controls: same-campus goal and progress workflows still work.
SELECT pg_temp.expect_rows('A1 case manager clears and restores a goal class on A1',
  $$UPDATE public.goals SET class_id = NULL WHERE id = pg_temp.id('43', 'a1')$$, 1);
SELECT pg_temp.expect_rows('A1 case manager links the goal back to the A1 class',
  $$UPDATE public.goals SET class_id = pg_temp.id('42', 'a1') WHERE id = pg_temp.id('43', 'a1')$$, 1);
SELECT pg_temp.expect_value('A1 case manager submits progress for an A1 goal through the RPC',
  $$SELECT (public.submit_weekly_progress(pg_temp.id('40', 'a1'), 'Fictional weekly note', NULL, CURRENT_DATE, pg_temp.id('43', 'a1')) IS NOT NULL)::text$$,
  'true');
RESET ROLE;

SELECT pg_temp.act_as(pg_temp.id('10', '03'));   -- course-planning scheduler at A1 only
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_fk('A1 scheduler adds an A1 item to a District B request',
  $$INSERT INTO public.student_course_request_items (school_id, request_id, course_offering_id)
    VALUES (pg_temp.id('00', 'a1'), pg_temp.id('54', 'b1'), pg_temp.id('52', 'a1'))$$,
  'student_course_request_items_request_school_fkey');
SELECT pg_temp.expect_fk('A1 scheduler adds a District B course to an A1 request',
  $$INSERT INTO public.student_course_request_items (school_id, request_id, course_offering_id, choice_type)
    VALUES (pg_temp.id('00', 'a1'), pg_temp.id('54', 'a1'), pg_temp.id('52', 'b1'), 'elective')$$,
  'student_course_request_items_offering_school_fkey');
SELECT pg_temp.expect_fk('A1 scheduler re-points an A1 request to a District B window',
  $$UPDATE public.student_course_requests SET window_id = pg_temp.id('53', 'b1') WHERE id = pg_temp.id('54', 'a1')$$,
  'student_course_requests_window_school_fkey');
SELECT pg_temp.expect_rows('A1 scheduler updates an A1 request item on A1 (positive)',
  $$UPDATE public.student_course_request_items SET preference_rank = 2 WHERE id = pg_temp.id('55', 'a1')$$, 1);
RESET ROLE;

SELECT pg_temp.act_as(pg_temp.id('10', '04'));   -- campus admin at A1 only
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_fk('A1 campus admin schedules a District B teacher on A1',
  $$INSERT INTO public.master_schedule_entries (school_id, teacher_id, class_period_id, school_year, entry_type)
    VALUES (pg_temp.id('00', 'a1'), pg_temp.id('35', 'b1'), pg_temp.id('41', 'a1'), '2026-2027', 'conference')$$,
  'master_schedule_entries_teacher_school_fkey');
SELECT pg_temp.expect_fk('A1 campus admin schedules an A1 teacher in a District B period',
  $$INSERT INTO public.master_schedule_entries (school_id, teacher_id, class_period_id, school_year, entry_type)
    VALUES (pg_temp.id('00', 'a1'), pg_temp.id('34', 'a1'), pg_temp.id('46', 'b1'), '2026-2027', 'conference')$$,
  'master_schedule_entries_class_period_school_fkey');
SELECT pg_temp.expect_fk('A1 campus admin schedules an A2 teacher on A1 (same district, other campus)',
  $$INSERT INTO public.master_schedule_entries (school_id, teacher_id, class_period_id, school_year, entry_type)
    VALUES (pg_temp.id('00', 'a1'), pg_temp.id('34', 'a2'), pg_temp.id('41', 'a1'), '2026-2027', 'conference')$$,
  'master_schedule_entries_teacher_school_fkey');
-- Positive controls: same-campus scheduling and inclusion still work.
SELECT pg_temp.expect_rows('A1 campus admin schedules an A1 teacher in an A1 period',
  $$INSERT INTO public.master_schedule_entries (school_id, teacher_id, class_period_id, school_year, entry_type)
    VALUES (pg_temp.id('00', 'a1'), pg_temp.id('34', 'a1'), pg_temp.id('41', 'a1'), '2026-2027', 'conference')$$, 1);
SELECT pg_temp.expect_rows('A1 campus admin reassigns an A1 inclusion teacher on A1',
  $$UPDATE public.inclusion_assignments SET school_year = '2026-2027' WHERE id = pg_temp.id('51', 'a1')$$, 1);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 3. Every bound reference, as service_role (RLS bypassed, so the key is the
--    only control): cross-district UPDATE, same-district cross-campus UPDATE,
--    and cross-district INSERT, each refused by its own key.
-- ---------------------------------------------------------------------------
SELECT pg_temp.act_as_service();
SET LOCAL ROLE service_role;

DO $matrix$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('classes',                      'class_period_id',          '41', '42', 'classes_class_period_school_fkey'),
      ('classes',                      'data_entry_person_id',     '33', '42', 'classes_data_entry_person_school_fkey'),
      ('data_entry_assignments',       'class_id',                 '42', '45', 'data_entry_assignments_class_school_fkey'),
      ('data_entry_assignments',       'data_entry_person_id',     '33', '45', 'data_entry_assignments_person_school_fkey'),
      ('goals',                        'class_id',                 '42', '43', 'goals_class_school_fkey'),
      ('weekly_progress',              'goal_id',                  '43', '44', 'weekly_progress_goal_school_fkey'),
      ('weekly_progress',              'class_id',                 '42', '44', 'weekly_progress_class_school_fkey'),
      ('weekly_progress',              'entered_by_id',            '33', '44', 'weekly_progress_entered_by_school_fkey'),
      ('master_schedule_entries',      'teacher_id',               '34', '50', 'master_schedule_entries_teacher_school_fkey'),
      ('master_schedule_entries',      'class_period_id',          '41', '50', 'master_schedule_entries_class_period_school_fkey'),
      ('inclusion_assignments',        'inclusion_teacher_id',     '34', '51', 'inclusion_assignments_teacher_school_fkey'),
      ('student_schedule_entries',     'class_period_id',          '41', '56', 'student_schedule_entries_class_period_school_fkey'),
      ('student_schedule_entries',     'course_offering_id',       '52', '56', 'student_schedule_entries_offering_school_fkey'),
      ('student_schedule_entries',     'master_schedule_entry_id', '50', '56', 'student_schedule_entries_master_entry_school_fkey'),
      ('student_schedule_entries',     'teacher_id',               '34', '56', 'student_schedule_entries_teacher_school_fkey'),
      ('student_course_requests',      'window_id',                '53', '54', 'student_course_requests_window_school_fkey'),
      ('student_course_request_items', 'request_id',               '54', '55', 'student_course_request_items_request_school_fkey'),
      ('student_course_request_items', 'course_offering_id',       '52', '55', 'student_course_request_items_offering_school_fkey'),
      ('student_graduation_progress',  'graduation_plan_id',       '60', '62', 'student_graduation_progress_plan_school_fkey'),
      ('graduation_requirements',      'graduation_plan_id',       '60', '61', 'graduation_requirements_plan_school_fkey'),
      ('student_course_history',       'repeat_of',                '63', '64', 'student_course_history_repeat_of_school_fkey'),
      ('student_enrollments',          'reentry_of',               '65', '66', 'student_enrollments_reentry_of_school_fkey')
    ) v(tbl, col, parent_type, row_type, con)
  LOOP
    PERFORM pg_temp.expect_fk(
      format('service_role %s.%s -> District B', r.tbl, r.col),
      format('UPDATE public.%I SET %I = %L WHERE id = %L', r.tbl, r.col, pg_temp.id(r.parent_type, 'b1'), pg_temp.id(r.row_type, 'a1')),
      r.con);
    PERFORM pg_temp.expect_fk(
      format('service_role %s.%s -> other campus A2', r.tbl, r.col),
      format('UPDATE public.%I SET %I = %L WHERE id = %L', r.tbl, r.col, pg_temp.id(r.parent_type, 'a2'), pg_temp.id(r.row_type, 'a1')),
      r.con);
    -- INSERT: copy the A1 row under a new id with only this reference switched
    -- to District B. Any other column stays on A1, so only this key can refuse it.
    PERFORM pg_temp.expect_fk(
      format('service_role INSERT %s with %s -> District B', r.tbl, r.col),
      format($i$INSERT INTO public.%1$I SELECT (jsonb_populate_record(NULL::public.%1$I,
                 to_jsonb(t) || jsonb_build_object('id', gen_random_uuid(), %2$L, %3$L))).*
               FROM public.%1$I t WHERE t.id = %4$L$i$,
             r.tbl, r.col, pg_temp.id(r.parent_type, 'b1'), pg_temp.id(r.row_type, 'a1')),
      r.con);
  END LOOP;
END
$matrix$;

-- inclusion_assignments.schedule_entry_id / class_period_id are also checked by
-- the older validate_inclusion_assignment trigger, which refuses a section or
-- period it cannot find on the row's campus before the key is reached. That
-- trigger is a business rule, not a tenancy control, so the keys are tested on
-- their own below with it disabled (as the owner, inside a savepoint).
RESET ROLE;
SAVEPOINT inclusion_keys;
ALTER TABLE public.inclusion_assignments DISABLE TRIGGER validate_inclusion_assignment_before_write;
SELECT pg_temp.expect_fk('owner inclusion_assignments.schedule_entry_id -> District B (key alone)',
  $$UPDATE public.inclusion_assignments SET schedule_entry_id = pg_temp.id('50', 'b1') WHERE id = pg_temp.id('51', 'a1')$$,
  'inclusion_assignments_schedule_entry_school_fkey');
SELECT pg_temp.expect_fk('owner inclusion_assignments.schedule_entry_id -> other campus A2 (key alone)',
  $$UPDATE public.inclusion_assignments SET schedule_entry_id = pg_temp.id('50', 'a2') WHERE id = pg_temp.id('51', 'a1')$$,
  'inclusion_assignments_schedule_entry_school_fkey');
SELECT pg_temp.expect_fk('owner INSERT inclusion assignment on a District B section (key alone)',
  $$INSERT INTO public.inclusion_assignments (school_id, schedule_entry_id, inclusion_teacher_id, class_period_id, school_year)
    VALUES (pg_temp.id('00', 'a1'), pg_temp.id('50', 'b1'), pg_temp.id('34', 'a1'), pg_temp.id('41', 'a1'), '2026-2027')$$,
  'inclusion_assignments_schedule_entry_school_fkey');
SELECT pg_temp.expect_fk('owner inclusion_assignments.class_period_id -> District B (key alone)',
  $$UPDATE public.inclusion_assignments SET class_period_id = pg_temp.id('41', 'b1') WHERE id = pg_temp.id('51', 'a1')$$,
  'inclusion_assignments_class_period_school_fkey');
SELECT pg_temp.expect_fk('owner inclusion_assignments.class_period_id -> other campus A2 (key alone)',
  $$UPDATE public.inclusion_assignments SET class_period_id = pg_temp.id('41', 'a2') WHERE id = pg_temp.id('51', 'a1')$$,
  'inclusion_assignments_class_period_school_fkey');
SELECT pg_temp.expect_fk('owner INSERT inclusion assignment in a District B period (key alone)',
  $$INSERT INTO public.inclusion_assignments (school_id, schedule_entry_id, inclusion_teacher_id, class_period_id, school_year)
    VALUES (pg_temp.id('00', 'a1'), pg_temp.id('50', 'a1'), pg_temp.id('34', 'a1'), pg_temp.id('41', 'b1'), '2026-2027')$$,
  'inclusion_assignments_class_period_school_fkey');
ROLLBACK TO SAVEPOINT inclusion_keys;
SET LOCAL ROLE service_role;

-- District-level references.
-- (Changing school_id on an existing usage row is already refused by the N-1
-- tenancy trigger; the key matters for INSERT.)
SELECT pg_temp.expect_fk('service_role inserts AI usage for District A at a District B campus',
  $$INSERT INTO public.district_ai_usage (user_id, district_id, school_id, assistant_key, model)
    VALUES (pg_temp.id('10', '01'), pg_temp.id('00', 'da'), pg_temp.id('00', 'b1'), 'schedule', 'fictional-model')$$,
  'district_ai_usage_school_district_fkey');
SELECT pg_temp.expect_rows('service_role inserts District A usage at campus A2 (allowed)',
  $$INSERT INTO public.district_ai_usage (user_id, district_id, school_id, assistant_key, model)
    VALUES (pg_temp.id('10', '01'), pg_temp.id('00', 'da'), pg_temp.id('00', 'a2'), 'schedule', 'fictional-model')$$, 1);
SELECT pg_temp.expect_fk('service_role links a District A district-level invitation to a District B membership',
  $$UPDATE public.district_invitations SET membership_id = pg_temp.id('20', '02') WHERE id = pg_temp.id('72', 'da')$$,
  'district_invitations_membership_district_fkey');
SELECT pg_temp.expect_fk('service_role links an A1 invitation to an A2 membership',
  $$UPDATE public.district_invitations SET membership_id = pg_temp.id('20', '07') WHERE id = pg_temp.id('71', 'a1')$$,
  'district_invitations_membership_school_fkey');

-- Positive controls: same-campus re-pointing works for nullable and required references.
SELECT pg_temp.expect_rows('service_role points an A1 schedule entry at the A1 spare teacher',
  $$UPDATE public.student_schedule_entries SET teacher_id = pg_temp.id('34', 'a1') WHERE id = pg_temp.id('56', 'a1')$$, 1);
SELECT pg_temp.expect_rows('service_role clears an A1 progress class',
  $$UPDATE public.weekly_progress SET class_id = NULL WHERE id = pg_temp.id('44', 'a1')$$, 1);
SELECT pg_temp.expect_rows('service_role sets an A1 progress class back to A1',
  $$UPDATE public.weekly_progress SET class_id = pg_temp.id('42', 'a1') WHERE id = pg_temp.id('44', 'a1')$$, 1);

-- graduation_requirements.school_id is immutable (N-1 trigger now covers it).
SELECT pg_temp.expect_denied('service_role moves a requirement to campus A2',
  $$UPDATE public.graduation_requirements SET school_id = pg_temp.id('00', 'a2'), graduation_plan_id = pg_temp.id('60', 'a2') WHERE id = pg_temp.id('61', 'a1')$$,
  'record_tenancy: graduation_requirements campus transfers require the audited transfer workflow%');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 4. Deletes in District B touch only District B. The District B admin
--    (no District A access) deletes its own objects; District A rows are
--    untouched and nothing in District A can block the delete.
-- ---------------------------------------------------------------------------
SELECT pg_temp.act_as(pg_temp.id('10', '05'));
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_rows('B admin deletes an unused B teacher that A tried to schedule',
  $$DELETE FROM public.teachers WHERE id = pg_temp.id('35', 'b1')$$, 1);
SELECT pg_temp.expect_rows('B admin deletes an unused B period that A tried to use',
  $$DELETE FROM public.class_periods WHERE id = pg_temp.id('46', 'b1')$$, 1);
SELECT pg_temp.expect_rows('B admin deletes its selection window (cascades to B requests only)',
  $$DELETE FROM public.course_selection_windows WHERE id = pg_temp.id('53', 'b1')$$, 1);
SELECT pg_temp.expect_rows('B admin deletes its graduation plan',
  $$DELETE FROM public.graduation_plans WHERE id = pg_temp.id('60', 'b1')$$, 1);
RESET ROLE;

-- Goals and classes are deleted by the owner here so the probe does not depend
-- on which admin policies allow those deletes; the cascade path is the same.
DELETE FROM public.goals WHERE id = pg_temp.id('43', 'b1');
DELETE FROM public.data_entry_assignments WHERE id = pg_temp.id('45', 'b1');
UPDATE public.weekly_progress SET class_id = NULL WHERE id = pg_temp.id('44', 'b1');
DELETE FROM public.classes WHERE id = pg_temp.id('42', 'b1');

SELECT pg_temp.expect_value('A1 request survives the B window delete',
  $$SELECT count(*)::text FROM public.student_course_requests WHERE id = pg_temp.id('54', 'a1')$$, '1');
SELECT pg_temp.expect_value('A1 request item survives the B window delete',
  $$SELECT count(*)::text FROM public.student_course_request_items WHERE request_id = pg_temp.id('54', 'a1')$$, '1');
SELECT pg_temp.expect_value('A1 data-entry assignment survives the B class delete',
  $$SELECT count(*)::text FROM public.data_entry_assignments WHERE id = pg_temp.id('45', 'a1')$$, '1');
SELECT pg_temp.expect_value('A1 progress keeps its A1 goal after the B goal delete',
  $$SELECT goal_id::text FROM public.weekly_progress WHERE id = pg_temp.id('44', 'a1')$$, pg_temp.id('43', 'a1')::text);
SELECT pg_temp.expect_value('A1 graduation requirements survive the B plan delete',
  $$SELECT count(*)::text FROM public.graduation_requirements WHERE school_id = pg_temp.id('00', 'a1')$$, '2');
SELECT pg_temp.expect_value('A1 graduation progress keeps its A1 plan',
  $$SELECT graduation_plan_id::text FROM public.student_graduation_progress WHERE id = pg_temp.id('62', 'a1')$$, pg_temp.id('60', 'a1')::text);
SELECT pg_temp.expect_value('B requirements were removed with the B plan',
  $$SELECT count(*)::text FROM public.graduation_requirements WHERE school_id = pg_temp.id('00', 'b1')$$, '0');

-- Same-campus delete actions still behave as before.
DELETE FROM public.goals WHERE id = pg_temp.id('43', 'a2');
SELECT pg_temp.expect_value('A2 progress goal is cleared when its A2 goal is deleted (SET NULL keeps school_id)',
  $$SELECT coalesce(goal_id::text, 'null') || '/' || school_id::text FROM public.weekly_progress WHERE id = pg_temp.id('44', 'a2')$$,
  'null/' || pg_temp.id('00', 'a2')::text);

-- ---------------------------------------------------------------------------
-- 5. Catalog guard (last, so the behavioral tests above must catch a missing
--    key on their own). private.unbound_tenant_references() must report
--    nothing on the real schema, and must itself report each kind of defect
--    below. Every probe builds one defect inside a savepoint and compares the
--    guard's COMPLETE report with the exact expected rows, so each rule of the
--    guard is proven on its own: no other key, policy or trigger is involved,
--    because nothing is written to the tables.
-- ---------------------------------------------------------------------------
CREATE FUNCTION pg_temp.expect_guard(p_label text, p_expected text[], p_apply_exceptions boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql AS $f$
-- Compares the guard's COMPLETE report with the expected findings. Each finding
-- is 'child | column | parent | tenant column | problem' ('-' for NULL), so a
-- wrong parent or tenant column fails the test even if the problem text matches.
DECLARE
  v_actual   text[];
  v_expected text[];
BEGIN
  SELECT coalesce(array_agg(r ORDER BY r), '{}') INTO v_actual
    FROM (SELECT g.child || ' | ' || g.col || ' | ' || coalesce(g.parent, '-') || ' | '
                 || coalesce(g.tenant_col, '-') || ' | ' || g.problem AS r
            FROM private.unbound_tenant_references(p_apply_exceptions) g) q;
  SELECT coalesce(array_agg(e ORDER BY e), '{}') INTO v_expected FROM unnest(p_expected) e;
  IF v_actual IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'C01 FAIL: guard % reported [%]; expected [%]',
      p_label, array_to_string(v_actual, '; '), array_to_string(v_expected, '; ');
  END IF;
END $f$;

SELECT pg_temp.expect_guard('baseline (real schema)', '{}');

-- The reviewed exceptions are exactly what the rules would otherwise report:
-- no stale exception, and nothing else is being excused.
SELECT pg_temp.expect_guard('baseline without exceptions', ARRAY[
  'public.district_invitations | membership_id | public.user_memberships | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL',
  'public.user_profiles | active_school_id | public.schools | - | untenanted child references a tenant-scoped table'], false);
SELECT pg_temp.expect_value('reviewed exceptions count',
  $$SELECT count(*)::text FROM private.tenant_reference_exceptions()$$, '2');

-- G1 missing composite tenant key
SAVEPOINT guard_probe;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_class_school_fkey;
SELECT pg_temp.expect_guard('G1 missing composite key', ARRAY[
  'public.goals | class_id | public.classes | school_id | no validated foreign key binds the reference to its tenant column']);
ROLLBACK TO SAVEPOINT guard_probe;

-- G2 composite key present but NOT VALID
SAVEPOINT guard_probe;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_class_school_fkey;
ALTER TABLE public.goals ADD CONSTRAINT goals_class_school_fkey
  FOREIGN KEY (class_id, school_id) REFERENCES public.classes (id, school_id) NOT VALID;
SELECT pg_temp.expect_guard('G2 NOT VALID composite key', ARRAY[
  'public.goals | class_id | public.classes | school_id | no validated foreign key binds the reference to its tenant column']);
ROLLBACK TO SAVEPOINT guard_probe;

-- G3-G5 use VALIDATED mis-mapped keys, so the guard cannot report them merely
-- for being NOT VALID: the fixture goals' class_id is cleared inside the
-- savepoint first, which lets the wrong mapping validate (MATCH SIMPLE skips
-- rows whose class_id is NULL). This is the reviewer's fail-open shape.
-- G3 swapped child-to-parent mapping
SAVEPOINT guard_probe;
UPDATE public.goals SET class_id = NULL;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_class_school_fkey;
ALTER TABLE public.goals ADD CONSTRAINT goals_class_school_fkey
  FOREIGN KEY (school_id, class_id) REFERENCES public.classes (id, school_id);
SELECT pg_temp.expect_value('G3 mis-mapped key is validated',
  $$SELECT convalidated::text FROM pg_constraint WHERE conname = 'goals_class_school_fkey'$$, 'true');
SELECT pg_temp.expect_guard('G3 swapped mapping', ARRAY[
  'public.goals | class_id | public.classes | school_id | no validated foreign key binds the reference to its tenant column',
  'public.goals | class_id | public.classes | school_id | non-tenant column mapped onto a parent tenant column (class_id -> school_id)',
  'public.goals | school_id | public.classes | school_id | tenant column mapped to the wrong parent column (school_id -> id)']);
ROLLBACK TO SAVEPOINT guard_probe;

-- G4 tenant column mapped to the wrong parent column
SAVEPOINT guard_probe;
UPDATE public.goals SET class_id = NULL;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_class_school_fkey;
ALTER TABLE public.classes ADD CONSTRAINT r5g_classes_id_period_key UNIQUE (id, class_period_id);
ALTER TABLE public.goals ADD CONSTRAINT goals_class_school_fkey
  FOREIGN KEY (class_id, school_id) REFERENCES public.classes (id, class_period_id);
SELECT pg_temp.expect_value('G4 mis-mapped key is validated',
  $$SELECT convalidated::text FROM pg_constraint WHERE conname = 'goals_class_school_fkey'$$, 'true');
SELECT pg_temp.expect_guard('G4 wrong parent tenant column', ARRAY[
  'public.goals | class_id | public.classes | school_id | no validated foreign key binds the reference to its tenant column',
  'public.goals | school_id | public.classes | school_id | tenant column mapped to the wrong parent column (school_id -> class_period_id)']);
ROLLBACK TO SAVEPOINT guard_probe;

-- G5 three-column key with the tenant column mapped to the wrong parent column
SAVEPOINT guard_probe;
UPDATE public.goals SET class_id = NULL;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_class_school_fkey;
ALTER TABLE public.classes ADD CONSTRAINT r5g_classes_three_key UNIQUE (id, school_id, class_period_id);
ALTER TABLE public.goals ADD CONSTRAINT goals_class_school_fkey
  FOREIGN KEY (class_id, student_id, school_id) REFERENCES public.classes (id, school_id, class_period_id);
SELECT pg_temp.expect_value('G5 mis-mapped key is validated',
  $$SELECT convalidated::text FROM pg_constraint WHERE conname = 'goals_class_school_fkey'$$, 'true');
SELECT pg_temp.expect_guard('G5 three-column mis-mapping', ARRAY[
  'public.goals | class_id | public.classes | school_id | no validated foreign key binds the reference to its tenant column',
  'public.goals | school_id | public.classes | school_id | tenant column mapped to the wrong parent column (school_id -> class_period_id)',
  'public.goals | student_id | public.classes | school_id | no validated foreign key binds the reference to its tenant column',
  'public.goals | student_id | public.classes | school_id | non-tenant column mapped onto a parent tenant column (student_id -> school_id)']);
ROLLBACK TO SAVEPOINT guard_probe;

-- G6 new reference created only as a composite key, with no single-column seed
SAVEPOINT guard_probe;
ALTER TABLE public.goals ADD COLUMN r5g_alt_class_id uuid, ADD COLUMN r5g_alt_class_name text;
ALTER TABLE public.classes ADD CONSTRAINT r5g_classes_id_name_key UNIQUE (id, class_name);
ALTER TABLE public.goals ADD CONSTRAINT r5g_goals_alt_class_fkey
  FOREIGN KEY (r5g_alt_class_id, r5g_alt_class_name) REFERENCES public.classes (id, class_name);
SELECT pg_temp.expect_guard('G6 composite-only key without a tenant column', ARRAY[
  'public.goals | r5g_alt_class_id | public.classes | school_id | no validated foreign key binds the reference to its tenant column',
  'public.goals | r5g_alt_class_name | public.classes | school_id | no validated foreign key binds the reference to its tenant column']);
ROLLBACK TO SAVEPOINT guard_probe;
-- Control: the same composite-only reference correctly bound is accepted.
SAVEPOINT guard_probe;
ALTER TABLE public.goals ADD COLUMN r5g_alt_class_id uuid;
ALTER TABLE public.goals ADD CONSTRAINT r5g_goals_alt_class_fkey
  FOREIGN KEY (r5g_alt_class_id, school_id) REFERENCES public.classes (id, school_id);
SELECT pg_temp.expect_guard('G6 control: composite-only key bound to school_id', '{}');
ROLLBACK TO SAVEPOINT guard_probe;

-- G7 district-scoped child referencing a campus-scoped table
SAVEPOINT guard_probe;
CREATE TABLE public.r5g_district_notes (
  id uuid PRIMARY KEY,
  district_id uuid NOT NULL REFERENCES public.districts (id),
  teacher_id uuid REFERENCES public.teachers (id));
SELECT pg_temp.expect_guard('G7 district child -> campus parent', ARRAY[
  'public.r5g_district_notes | teacher_id | public.teachers | - | district-scoped child references a campus-scoped table that has no district_id to bind']);
ROLLBACK TO SAVEPOINT guard_probe;

-- G8 nullable child tenant column, MATCH SIMPLE composite key
SAVEPOINT guard_probe;
CREATE TABLE public.r5g_loose (
  id uuid PRIMARY KEY,
  school_id uuid REFERENCES public.schools (id),
  teacher_id uuid,
  CONSTRAINT r5g_loose_teacher_school_fkey FOREIGN KEY (teacher_id, school_id) REFERENCES public.teachers (id, school_id));
SELECT pg_temp.expect_guard('G8 nullable tenant column, MATCH SIMPLE', ARRAY[
  'public.r5g_loose | teacher_id | public.teachers | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;
-- Control: MATCH FULL closes the gap.
SAVEPOINT guard_probe;
CREATE TABLE public.r5g_loose (
  id uuid PRIMARY KEY,
  school_id uuid REFERENCES public.schools (id),
  teacher_id uuid,
  CONSTRAINT r5g_loose_teacher_school_fkey FOREIGN KEY (teacher_id, school_id) REFERENCES public.teachers (id, school_id) MATCH FULL);
SELECT pg_temp.expect_guard('G8 control: MATCH FULL', '{}');
ROLLBACK TO SAVEPOINT guard_probe;

-- G9 reference into a tenant-scoped table outside public
SAVEPOINT guard_probe;
CREATE SCHEMA r5g_ext;
CREATE TABLE r5g_ext.campus_things (id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id));
ALTER TABLE public.goals ADD COLUMN r5g_thing_id uuid REFERENCES r5g_ext.campus_things (id);
SELECT pg_temp.expect_guard('G9 cross-schema reference', ARRAY[
  'public.goals | r5g_thing_id | r5g_ext.campus_things | school_id | no validated foreign key binds the reference to its tenant column']);
ROLLBACK TO SAVEPOINT guard_probe;
-- Control: the same cross-schema reference correctly bound is accepted.
SAVEPOINT guard_probe;
CREATE SCHEMA r5g_ext;
CREATE TABLE r5g_ext.campus_things (id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id), UNIQUE (id, school_id));
ALTER TABLE public.goals ADD COLUMN r5g_thing_id uuid,
  ADD CONSTRAINT r5g_goals_thing_fkey FOREIGN KEY (r5g_thing_id, school_id) REFERENCES r5g_ext.campus_things (id, school_id);
SELECT pg_temp.expect_guard('G9 control: cross-schema reference bound to school_id', '{}');
ROLLBACK TO SAVEPOINT guard_probe;

-- G10 tenant column under another name must not make a table look untenanted
SAVEPOINT guard_probe;
CREATE TABLE public.r5g_campus_named (
  id uuid PRIMARY KEY,
  campus_id uuid NOT NULL REFERENCES public.schools (id),
  teacher_id uuid REFERENCES public.teachers (id));
SELECT pg_temp.expect_guard('G10 differently named tenant column', ARRAY[
  'public.r5g_campus_named | campus_id | public.schools | - | untenanted child references a tenant-scoped table',
  'public.r5g_campus_named | teacher_id | public.teachers | - | untenanted child references a tenant-scoped table']);
ROLLBACK TO SAVEPOINT guard_probe;
SAVEPOINT guard_probe;
ALTER TABLE public.goals ADD COLUMN home_campus_id uuid;
SELECT pg_temp.expect_guard('G10b tenant-like column with no foreign key', ARRAY[
  'public.goals | home_campus_id | - | - | tenant-like column is not school_id/district_id and has no foreign key']);
ROLLBACK TO SAVEPOINT guard_probe;

-- G11 campus child without district_id referencing a district-scoped table
SAVEPOINT guard_probe;
ALTER TABLE public.district_ai_assistant_settings ADD CONSTRAINT r5g_settings_id_key UNIQUE (id);
ALTER TABLE public.goals ADD COLUMN r5g_setting_id uuid REFERENCES public.district_ai_assistant_settings (id);
SELECT pg_temp.expect_guard('G11 campus child -> district parent', ARRAY[
  'public.goals | r5g_setting_id | public.district_ai_assistant_settings | - | child without district_id references a district-scoped table']);
ROLLBACK TO SAVEPOINT guard_probe;

-- G12 new ordinary single-column reference between campus tables
SAVEPOINT guard_probe;
ALTER TABLE public.goals ADD COLUMN r5g_teacher_id uuid REFERENCES public.teachers (id);
SELECT pg_temp.expect_guard('G12 new single-column campus reference', ARRAY[
  'public.goals | r5g_teacher_id | public.teachers | school_id | no validated foreign key binds the reference to its tenant column']);
ROLLBACK TO SAVEPOINT guard_probe;

-- ---------------------------------------------------------------------------
-- Round 5A.2 probes (B-1, B-2, B-3). Same rules as above: each builds one
-- defect in a savepoint and requires the guard's complete, exact report.
-- ---------------------------------------------------------------------------

-- B-1: an extra nullable column in a validated binding key. MATCH SIMPLE skips
-- the whole key when that column is NULL, so the tenant binding is not
-- enforced. The guard must report it; then, as proof that this is a real
-- hole and not a cosmetic finding, an ordinary A1 case manager uses the
-- unsafe key to link an A1 goal to a District B class.
SAVEPOINT guard_probe;
UPDATE public.goals SET class_id = NULL;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_class_school_fkey;
ALTER TABLE public.classes ADD CONSTRAINT r5g_classes_three_key UNIQUE (id, school_id, class_period_id);
ALTER TABLE public.goals ADD COLUMN r5g_period uuid;                       -- nullable
ALTER TABLE public.goals ADD CONSTRAINT goals_class_school_fkey
  FOREIGN KEY (class_id, school_id, r5g_period) REFERENCES public.classes (id, school_id, class_period_id);
SELECT pg_temp.expect_value('B-1 unsafe key is validated',
  $$SELECT convalidated::text FROM pg_constraint WHERE conname = 'goals_class_school_fkey'$$, 'true');
SELECT pg_temp.expect_guard('B-1 extra nullable column in the binding key', ARRAY[
  'public.goals | class_id | public.classes | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
INSERT INTO public.classes (id, school_id, class_name, class_period_id)
  VALUES (pg_temp.id('47', 'b1'), pg_temp.id('00', 'b1'), 'R5 B-1 class on B1', pg_temp.id('41', 'b1'));
SELECT pg_temp.act_as(pg_temp.id('10', '02'));   -- case manager at A1 only
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_rows('B-1 demonstration: without the guard the unsafe key lets an A1 case manager link a District B class',
  $$UPDATE public.goals SET class_id = pg_temp.id('47', 'b1') WHERE id = pg_temp.id('43', 'a1')$$, 1);
RESET ROLE;
ROLLBACK TO SAVEPOINT guard_probe;
-- B-1 variant: the same key with the legacy single-column key also dropped.
SAVEPOINT guard_probe;
UPDATE public.goals SET class_id = NULL;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_class_school_fkey;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_class_id_fkey;
ALTER TABLE public.classes ADD CONSTRAINT r5g_classes_three_key UNIQUE (id, school_id, class_period_id);
ALTER TABLE public.goals ADD COLUMN r5g_period uuid;
ALTER TABLE public.goals ADD CONSTRAINT goals_class_school_fkey
  FOREIGN KEY (class_id, school_id, r5g_period) REFERENCES public.classes (id, school_id, class_period_id);
SELECT pg_temp.expect_guard('B-1b unsafe key is the only key', ARRAY[
  'public.goals | class_id | public.classes | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;
-- B-1 control: the same key with the extra column NOT NULL is safe.
SAVEPOINT guard_probe;
UPDATE public.goals SET class_id = NULL;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_class_school_fkey;
ALTER TABLE public.classes ADD CONSTRAINT r5g_classes_three_key UNIQUE (id, school_id, class_period_id);
ALTER TABLE public.goals ADD COLUMN r5g_period uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000000';
ALTER TABLE public.goals ADD CONSTRAINT goals_class_school_fkey
  FOREIGN KEY (class_id, school_id, r5g_period) REFERENCES public.classes (id, school_id, class_period_id);
SELECT pg_temp.expect_guard('B-1 control: extra column NOT NULL', '{}');
ROLLBACK TO SAVEPOINT guard_probe;

-- B-2 / B4: child.school_id -> schools.id must also bind district_id when the
-- child carries district_id.
SAVEPOINT guard_probe;
CREATE TABLE public.r5g_usage (
  id uuid PRIMARY KEY,
  district_id uuid NOT NULL REFERENCES public.districts (id),
  school_id uuid NOT NULL REFERENCES public.schools (id));
SELECT pg_temp.expect_guard('B4 school_id -> schools without the district pairing', ARRAY[
  'public.r5g_usage | school_id | public.schools | district_id | no validated foreign key binds the reference to its tenant column']);
ROLLBACK TO SAVEPOINT guard_probe;
SAVEPOINT guard_probe;
CREATE TABLE public.r5g_usage (
  id uuid PRIMARY KEY,
  district_id uuid NOT NULL REFERENCES public.districts (id),
  school_id uuid NOT NULL,
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (id, district_id));
SELECT pg_temp.expect_guard('B4 control: school_id paired with district_id', '{}');
ROLLBACK TO SAVEPOINT guard_probe;

-- B-2 / B4: a non-tenant column referencing either tenant root.
SAVEPOINT guard_probe;
ALTER TABLE public.goals ADD COLUMN r5g_other_school uuid REFERENCES public.schools (id);
CREATE TABLE public.r5g_dnote (
  id uuid PRIMARY KEY,
  district_id uuid NOT NULL REFERENCES public.districts (id),
  r5g_other_district uuid REFERENCES public.districts (id));
SELECT pg_temp.expect_guard('B4 non-tenant columns into the roots', ARRAY[
  'public.goals | r5g_other_school | public.schools | - | non-tenant column references a tenant root table',
  'public.r5g_dnote | r5g_other_district | public.districts | - | non-tenant column references a tenant root table']);
ROLLBACK TO SAVEPOINT guard_probe;

-- B-2: a campus-and-district child whose district binding is missing.
SAVEPOINT guard_probe;
CREATE TABLE public.r5g_cd_parent (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL, district_id uuid NOT NULL,
  UNIQUE (id, school_id), UNIQUE (id, district_id),
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (id, district_id));
CREATE TABLE public.r5g_cd_child (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL, district_id uuid NOT NULL, parent_id uuid,
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (id, district_id),
  FOREIGN KEY (parent_id, school_id) REFERENCES public.r5g_cd_parent (id, school_id));
SELECT pg_temp.expect_guard('B1/B2/B3 campus+district child missing the district binding', ARRAY[
  'public.r5g_cd_child | parent_id | public.r5g_cd_parent | district_id | no validated foreign key binds the reference to its tenant column']);
ALTER TABLE public.r5g_cd_child ADD FOREIGN KEY (parent_id, district_id) REFERENCES public.r5g_cd_parent (id, district_id);
SELECT pg_temp.expect_guard('B1/B2/B3 control: both bindings present', '{}');
ROLLBACK TO SAVEPOINT guard_probe;

-- B-2: the only binding key is validated but points at a DIFFERENT parent.
SAVEPOINT guard_probe;
UPDATE public.goals SET class_id = NULL;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_class_school_fkey;
ALTER TABLE public.goals ADD CONSTRAINT r5g_goals_class_as_period_fkey
  FOREIGN KEY (class_id, school_id) REFERENCES public.class_periods (id, school_id);
SELECT pg_temp.expect_guard('binding key to a different parent', ARRAY[
  'public.goals | class_id | public.classes | school_id | no validated foreign key binds the reference to its tenant column']);
ROLLBACK TO SAVEPOINT guard_probe;

-- B-2: partitioned child tables (the partitioned table and its partition).
SAVEPOINT guard_probe;
CREATE TABLE public.r5g_part (id uuid NOT NULL, school_id uuid NOT NULL, teacher_id uuid REFERENCES public.teachers (id))
  PARTITION BY LIST (school_id);
CREATE TABLE public.r5g_part_one PARTITION OF public.r5g_part FOR VALUES IN ('00000000-0000-4000-8000-000000000001');
SELECT pg_temp.expect_guard('partitioned child', ARRAY[
  'public.r5g_part | teacher_id | public.teachers | school_id | no validated foreign key binds the reference to its tenant column',
  'public.r5g_part_one | teacher_id | public.teachers | school_id | no validated foreign key binds the reference to its tenant column']);
ROLLBACK TO SAVEPOINT guard_probe;
SAVEPOINT guard_probe;
CREATE TABLE public.r5g_part (id uuid NOT NULL, school_id uuid NOT NULL, teacher_id uuid,
  FOREIGN KEY (teacher_id, school_id) REFERENCES public.teachers (id, school_id)) PARTITION BY LIST (school_id);
CREATE TABLE public.r5g_part_one PARTITION OF public.r5g_part FOR VALUES IN ('00000000-0000-4000-8000-000000000001');
SELECT pg_temp.expect_guard('partitioned child control', '{}');
ROLLBACK TO SAVEPOINT guard_probe;

-- B-2 / M1: tenant columns mapped to the wrong column of a root.
SAVEPOINT guard_probe;
ALTER TABLE public.districts ADD COLUMN r5g_alt uuid UNIQUE;
ALTER TABLE public.schools ADD COLUMN r5g_alt uuid UNIQUE;
CREATE TABLE public.r5g_m1 (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES public.schools (r5g_alt),
  district_id uuid NOT NULL REFERENCES public.districts (r5g_alt));
CREATE TABLE public.r5g_m1b (id uuid PRIMARY KEY, district_id uuid NOT NULL REFERENCES public.schools (id));
SELECT pg_temp.expect_guard('M1 campus-root and district-root mis-mappings', ARRAY[
  'public.r5g_m1 | district_id | public.districts | district_id | tenant column mapped to the wrong parent column (district_id -> r5g_alt)',
  'public.r5g_m1 | school_id | public.schools | school_id | tenant column mapped to the wrong parent column (school_id -> r5g_alt)',
  'public.r5g_m1b | district_id | public.schools | district_id | tenant column mapped to the wrong parent column (district_id -> id)']);
ROLLBACK TO SAVEPOINT guard_probe;

-- B-2 / M2: a non-tenant column mapped onto a parent's district_id.
SAVEPOINT guard_probe;
CREATE TABLE public.r5g_dparent (id uuid PRIMARY KEY, district_id uuid NOT NULL UNIQUE REFERENCES public.districts (id));
CREATE TABLE public.r5g_m2 (
  id uuid PRIMARY KEY,
  district_id uuid NOT NULL REFERENCES public.districts (id),
  r5g_x uuid REFERENCES public.r5g_dparent (district_id));
SELECT pg_temp.expect_guard('M2 onto district_id', ARRAY[
  'public.r5g_m2 | r5g_x | public.r5g_dparent | district_id | no validated foreign key binds the reference to its tenant column',
  'public.r5g_m2 | r5g_x | public.r5g_dparent | district_id | non-tenant column mapped onto a parent tenant column (r5g_x -> district_id)']);
ROLLBACK TO SAVEPOINT guard_probe;

-- B-2 / T1: tenant-like names containing school, district and tenant.
SAVEPOINT guard_probe;
ALTER TABLE public.goals ADD COLUMN home_school_id uuid, ADD COLUMN prior_district_id uuid, ADD COLUMN tenant_id uuid;
SELECT pg_temp.expect_guard('T1 school / district / tenant names', ARRAY[
  'public.goals | home_school_id | - | - | tenant-like column is not school_id/district_id and has no foreign key',
  'public.goals | prior_district_id | - | - | tenant-like column is not school_id/district_id and has no foreign key',
  'public.goals | tenant_id | - | - | tenant-like column is not school_id/district_id and has no foreign key']);
ROLLBACK TO SAVEPOINT guard_probe;

-- B-3: the district_invitations exception covers only the school_id binding.
-- (That it still excuses that binding is proven by the two baseline checks.)
-- A nullable district_id is a district-binding defect: it must be reported.
SAVEPOINT guard_probe;
ALTER TABLE public.district_invitations ALTER COLUMN district_id DROP NOT NULL;
SELECT pg_temp.expect_guard('B-3 district-binding defect on district_invitations is not excused', ARRAY[
  'public.district_invitations | membership_id | public.user_memberships | district_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL',
  'public.district_invitations | school_id | public.schools | district_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;
-- B-3: a different problem on the excused reference is not excused either.
SAVEPOINT guard_probe;
ALTER TABLE public.district_invitations DROP CONSTRAINT district_invitations_membership_school_fkey;
SELECT pg_temp.expect_guard('B-3 missing campus key on district_invitations is not excused', ARRAY[
  'public.district_invitations | membership_id | public.user_memberships | school_id | no validated foreign key binds the reference to its tenant column']);
ROLLBACK TO SAVEPOINT guard_probe;

-- ---------------------------------------------------------------------------
-- Round 5A.3 probes: N1 (nullable columns under MATCH SIMPLE). Each builds one
-- schema shape in a savepoint and requires the guard's exact report. Shapes
-- A, A2, B, P2, P2b, P3 and U were all reported as NOTHING by the 5A.2 guard.
-- ---------------------------------------------------------------------------

-- 5A.3-A: parent PRIMARY KEY (id, school_id); child school_id nullable. The
-- tenant column sits inside every unique key of the parent, which the 5A.2
-- rule never examined. Then prove the hole: a District A row (school_id NULL)
-- points at a District B parent row.
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (
  id uuid NOT NULL, school_id uuid NOT NULL REFERENCES public.schools (id),
  PRIMARY KEY (id, school_id));
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY,
  district_id uuid NOT NULL REFERENCES public.districts (id),
  school_id uuid,                                   -- nullable
  par_id uuid,
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (id, district_id),
  FOREIGN KEY (par_id, school_id) REFERENCES public.r5n_par (id, school_id));
SELECT pg_temp.expect_guard('5A.3-A composite PK parent, nullable child school_id', ARRAY[
  'public.r5n_child | par_id | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
INSERT INTO public.r5n_par (id, school_id) VALUES (pg_temp.id('48', 'b1'), pg_temp.id('00', 'b1'));
SELECT pg_temp.expect_rows('5A.3-A demonstration: a District A row with NULL school_id names a District B parent',
  $$INSERT INTO public.r5n_child (id, district_id, school_id, par_id)
    VALUES (pg_temp.id('49', 'a1'), pg_temp.id('00', 'da'), NULL, pg_temp.id('48', 'b1'))$$, 1);
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-A2: the same with a campus-partitioned parent (PostgreSQL requires the
-- partition key in the primary key).
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (id uuid NOT NULL, school_id uuid NOT NULL, PRIMARY KEY (id, school_id))
  PARTITION BY LIST (school_id);
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY,
  district_id uuid NOT NULL REFERENCES public.districts (id),
  school_id uuid, par_id uuid,
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (id, district_id),
  FOREIGN KEY (par_id, school_id) REFERENCES public.r5n_par (id, school_id));
SELECT pg_temp.expect_guard('5A.3-A2 partitioned parent, nullable child school_id', ARRAY[
  'public.r5n_child | par_id | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-B: parent has UNIQUE (id) INCLUDE (school_id) and no primary key.
-- school_id is an INCLUDE column, not part of the unique key; the child's
-- nullable school_id must be reported.
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (id uuid NOT NULL, school_id uuid NOT NULL REFERENCES public.schools (id));
CREATE UNIQUE INDEX r5n_par_id_incl ON public.r5n_par (id) INCLUDE (school_id);
ALTER TABLE public.r5n_par ADD CONSTRAINT r5n_par_id_school_key UNIQUE (id, school_id);
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY,
  district_id uuid NOT NULL REFERENCES public.districts (id),
  school_id uuid, par_id uuid,
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (id, district_id),
  FOREIGN KEY (par_id, school_id) REFERENCES public.r5n_par (id, school_id));
SELECT pg_temp.expect_value('5A.3-B the INCLUDE index really has 1 key attribute',
  $$SELECT indnkeyatts::text || '/' || indnatts::text FROM pg_index WHERE indexrelid = 'public.r5n_par_id_incl'::regclass$$, '1/2');
SELECT pg_temp.expect_guard('5A.3-B unique (id) INCLUDE (school_id), nullable child school_id', ARRAY[
  'public.r5n_child | par_id | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-B2 (control): PRIMARY KEY (id) INCLUDE (y). y is NOT an identity column,
-- so a NOT NULL consistency column mapped to y is held only to rule (a) and
-- the nullable par_id (the real reference) is fine: silent. Treating INCLUDE
-- columns as key attributes would wrongly report par_y.
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (
  id uuid NOT NULL, school_id uuid NOT NULL REFERENCES public.schools (id), y uuid NOT NULL,
  PRIMARY KEY (id) INCLUDE (y));
ALTER TABLE public.r5n_par ADD CONSTRAINT r5n_par_three UNIQUE (id, school_id, y);
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES public.schools (id),
  par_id uuid,                                      -- nullable reference
  par_y uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000000',
  FOREIGN KEY (par_id, school_id, par_y) REFERENCES public.r5n_par (id, school_id, y));
SELECT pg_temp.expect_guard('5A.3-B2 control: INCLUDE column is not identity', '{}');
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-C (control): the safe equivalent of A, child school_id NOT NULL.
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (
  id uuid NOT NULL, school_id uuid NOT NULL REFERENCES public.schools (id),
  PRIMARY KEY (id, school_id));
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES public.schools (id),
  par_id uuid,
  FOREIGN KEY (par_id, school_id) REFERENCES public.r5n_par (id, school_id));
SELECT pg_temp.expect_guard('5A.3-C control: composite PK parent, child school_id NOT NULL', '{}');
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-P2: no primary key, only UNIQUE (id, y); extra column par_y nullable.
-- Identity cannot be classified, so every column counts (fail closed).
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (
  id uuid NOT NULL, school_id uuid NOT NULL REFERENCES public.schools (id), y uuid NOT NULL,
  UNIQUE (id, y), UNIQUE (id, school_id, y));
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id), par_id uuid, par_y uuid,
  FOREIGN KEY (par_id, school_id, par_y) REFERENCES public.r5n_par (id, school_id, y));
SELECT pg_temp.expect_guard('5A.3-P2 no primary key, UNIQUE (id, y), nullable extra column', ARRAY[
  'public.r5n_child | par_id | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL',
  'public.r5n_child | par_y | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-P2b: PRIMARY KEY (id, y); nullable par_y lets par_id name a row while
-- the key is skipped.
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (
  id uuid NOT NULL, school_id uuid NOT NULL REFERENCES public.schools (id), y uuid NOT NULL,
  PRIMARY KEY (id, y), UNIQUE (id, school_id, y));
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id), par_id uuid, par_y uuid,
  FOREIGN KEY (par_id, school_id, par_y) REFERENCES public.r5n_par (id, school_id, y));
SELECT pg_temp.expect_guard('5A.3-P2b PRIMARY KEY (id, y), nullable extra column', ARRAY[
  'public.r5n_child | par_id | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL',
  'public.r5n_child | par_y | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-P3: identity only through an expression unique index (no primary key):
-- cannot be classified, so fail closed.
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (
  id uuid NOT NULL, school_id uuid NOT NULL REFERENCES public.schools (id), y uuid NOT NULL,
  UNIQUE (id, school_id, y));
CREATE UNIQUE INDEX r5n_par_idtext ON public.r5n_par ((id::text));
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id), par_id uuid, par_y uuid,
  FOREIGN KEY (par_id, school_id, par_y) REFERENCES public.r5n_par (id, school_id, y));
SELECT pg_temp.expect_guard('5A.3-P3 identity only through an expression index', ARRAY[
  'public.r5n_child | par_id | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL',
  'public.r5n_child | par_y | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-P3b: a primary key exists, and code is identifying ONLY through an
-- expression unique index lower(code); the foreign key's own target
-- (id, school_id, code) is a superset of the primary key, so without the
-- fail-closed expression rule code would not count as identity. A row with
-- par_id NULL and par_code set names a parent through lower(code) while the
-- key is skipped.
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (
  id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id), code text NOT NULL,
  UNIQUE (id, school_id, code));
CREATE UNIQUE INDEX r5n_par_lower_code ON public.r5n_par (lower(code));
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id),
  par_id uuid,                                      -- nullable
  par_code text NOT NULL DEFAULT 'x',
  FOREIGN KEY (par_id, school_id, par_code) REFERENCES public.r5n_par (id, school_id, code));
SELECT pg_temp.expect_guard('5A.3-P3b expression unique index is the only identity for code', ARRAY[
  'public.r5n_child | par_code | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-U: a non-primary unique key (code) is an identity too. par_y is reported as well:
-- y is a key attribute of the non-primary unique keys (code, school_id, y),
-- so it counts as identity. That is conservative (a NULL par_code does not let
-- y alone name a row) and is a documented fail-closed false positive.
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (
  id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id),
  code text NOT NULL UNIQUE, y uuid NOT NULL,
  UNIQUE (code, school_id, y));
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id),
  par_code text, par_y uuid,
  FOREIGN KEY (par_code, school_id, par_y) REFERENCES public.r5n_par (code, school_id, y));
SELECT pg_temp.expect_guard('5A.3-U non-primary unique key is an identity', ARRAY[
  'public.r5n_child | par_code | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL',
  'public.r5n_child | par_y | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-U2: code2 is identifying ONLY through a partial unique index
-- (code2 WHERE active); the foreign key's target (id, school_id, code2) is a
-- superset of the primary key. Partial unique indexes still count.
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (
  id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id), code2 text NOT NULL, active boolean,
  UNIQUE (id, school_id, code2));
CREATE UNIQUE INDEX r5n_par_code2_active ON public.r5n_par (code2) WHERE active;
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY, school_id uuid NOT NULL REFERENCES public.schools (id),
  par_id uuid,                                      -- nullable
  par_code2 text NOT NULL DEFAULT 'x',
  FOREIGN KEY (par_id, school_id, par_code2) REFERENCES public.r5n_par (id, school_id, code2));
SELECT pg_temp.expect_guard('5A.3-U2 partial unique index is the only identity for code2', ARRAY[
  'public.r5n_child | par_code2 | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;

-- 5A.3-D: rule (a) on its own. The parent's primary key is the tenant column
-- itself (one row per campus), so it has no non-tenant identity column and
-- rule (b) never applies; only rule (a) reports the nullable child school_id.
SAVEPOINT guard_probe;
CREATE TABLE public.r5n_par (
  school_id uuid PRIMARY KEY REFERENCES public.schools (id), code text NOT NULL,
  UNIQUE (code, school_id));
CREATE TABLE public.r5n_child (
  id uuid PRIMARY KEY,
  district_id uuid NOT NULL REFERENCES public.districts (id),
  school_id uuid,                                   -- nullable
  par_code text,
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (id, district_id),
  FOREIGN KEY (par_code, school_id) REFERENCES public.r5n_par (code, school_id));
SELECT pg_temp.expect_guard('5A.3-D tenant-keyed parent: rule (a) alone', ARRAY[
  'public.r5n_child | par_code | public.r5n_par | school_id | nullable column in the binding key: MATCH SIMPLE skips the whole key when any of its columns is NULL']);
ROLLBACK TO SAVEPOINT guard_probe;

DO $done$ BEGIN RAISE NOTICE 'PASS: R4-01/R4-02 reference tenancy suite'; END $done$;

ROLLBACK;
