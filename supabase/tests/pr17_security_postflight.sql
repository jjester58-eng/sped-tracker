-- PR #17 post-migration structural security assertions.
-- Run ONLY against a disposable staging database after applying the canonical
-- 45 migrations and PR #17's 20261207090000 remediation migration.
-- This is a catalog/privilege check, NOT a substitute for authenticated role
-- session tests in docs/security/AUTHORIZATION_TEST_MATRIX.md.
--
-- Expected behavior:
--   * authenticated cannot INSERT weekly_progress directly, including columns
--   * internal progress implementation RPCs are not executable by clients
--   * approved public progress RPCs remain executable
--   * legacy weekly_progress INSERT policy is gone
--   * meeting SELECT/UPDATE/DELETE policies are reassignment-aware

DO $$
DECLARE
  v_policy_count integer;
  v_policy_text text;
BEGIN
  IF has_table_privilege('authenticated', 'public.weekly_progress', 'INSERT') THEN
    RAISE EXCEPTION 'FAIL: authenticated retains table-level INSERT on weekly_progress';
  END IF;

  IF has_any_column_privilege('authenticated', 'public.weekly_progress', 'INSERT') THEN
    RAISE EXCEPTION 'FAIL: authenticated retains column-level INSERT on weekly_progress';
  END IF;

  IF has_function_privilege(
    'authenticated',
    'private.submit_weekly_progress(uuid,text,text,date,uuid)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'FAIL: authenticated can execute private.submit_weekly_progress';
  END IF;

  IF has_function_privilege(
    'authenticated',
    'private.submit_weekly_progress_batch(jsonb,date)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'FAIL: authenticated can execute private.submit_weekly_progress_batch';
  END IF;

  IF NOT has_function_privilege(
    'authenticated',
    'public.submit_weekly_progress(uuid,text,text,date,uuid)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'FAIL: approved public.submit_weekly_progress RPC is not executable';
  END IF;

  IF NOT has_function_privilege(
    'authenticated',
    'public.submit_weekly_progress_batch(jsonb,date)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'FAIL: approved public.submit_weekly_progress_batch RPC is not executable';
  END IF;

  SELECT count(*) INTO v_policy_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'weekly_progress'
    AND cmd = 'INSERT'
    AND 'authenticated' = ANY (roles);

  IF v_policy_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: authenticated weekly_progress INSERT policy remains (% policies)', v_policy_count;
  END IF;

  FOREACH v_policy_text IN ARRAY ARRAY['SELECT', 'UPDATE', 'DELETE']
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'meetings'
        AND cmd = v_policy_text
        AND 'authenticated' = ANY (roles)
        AND coalesce(qual, '') ILIKE '%is_student_case_manager%'
    ) THEN
      RAISE EXCEPTION 'FAIL: meetings % policy is missing reassignment-aware case-manager check', v_policy_text;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'meetings'
      AND cmd IN ('SELECT', 'UPDATE', 'DELETE')
      AND 'authenticated' = ANY (roles)
      AND coalesce(qual, '') ILIKE '%owner_user_id%'
  ) THEN
    RAISE EXCEPTION 'FAIL: legacy meeting owner-based access remains in SELECT/UPDATE/DELETE policy';
  END IF;

  RAISE NOTICE 'PASS: PR #17 structural security assertions passed. Authenticated role-session tests are still required.';
END;
$$;
