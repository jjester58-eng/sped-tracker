-- P-01 regression tests: platform-administrator status requires a confirmed,
-- non-SSO identity and can never come from profile data or JWT claims.
-- Also checks that the shared migration chain seeds no tenant identities.
-- Fictional addresses only. Run on a disposable local database after a clean
-- migration rebuild. Everything rolls back.

BEGIN;

CREATE FUNCTION pg_temp.act_as(p_user uuid, p_extra jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE sql AS $f$
  SELECT set_config('request.jwt.claim.sub', p_user::text, true),
         set_config('request.jwt.claims',
           (jsonb_build_object('sub', p_user, 'role', 'authenticated') || p_extra)::text, true);
$f$;

CREATE FUNCTION pg_temp.expect_admin(p_label text, p_expected boolean)
RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  IF private.is_platform_admin() IS DISTINCT FROM p_expected
     OR public.is_platform_admin() IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'C01 FAIL: % (expected platform admin = %)', p_label, p_expected;
  END IF;
END $f$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

DO $chain$
BEGIN
  IF EXISTS (SELECT 1 FROM public.districts WHERE slug = 'weatherford-isd') THEN
    RAISE EXCEPTION 'C01 FAIL: shared migrations still seed a tenant district';
  END IF;
  IF EXISTS (SELECT 1 FROM public.platform_admin_allowlist WHERE email NOT LIKE '%@example.test') THEN
    RAISE EXCEPTION 'C01 FAIL: shared migrations still seed real platform-admin identities';
  END IF;
END;
$chain$;

INSERT INTO auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, is_sso_user, raw_user_meta_data, created_at, updated_at) VALUES
  ('c5000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'p01-confirmed@example.test',   '', now(), false, '{}', now(), now()),
  ('c5000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'p01-unconfirmed@example.test', '', NULL,  false, '{}', now(), now()),
  ('c5000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'p01-sso@example.test',         '', now(), true,  '{}', now(), now()),
  ('c5000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'p01-pinned@example.test',      '', now(), false, '{}', now(), now()),
  ('c5000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'p01-ordinary@example.test',    '', now(), false,
     '{"email":"p01-confirmed@example.test","role":"platform_admin","is_platform_admin":true}', now(), now());

INSERT INTO public.platform_admin_allowlist (email, active, user_id) VALUES
  ('p01-confirmed@example.test', true, NULL),
  ('p01-unconfirmed@example.test', true, NULL),
  ('p01-sso@example.test', true, NULL),
  ('p01-pinned@example.test', true, 'c5000000-0000-4000-8000-000000000001');

-- Profile data claiming an allowlisted address must not matter.
UPDATE public.user_profiles SET email = 'p01-confirmed@example.test' WHERE user_id = 'c5000000-0000-4000-8000-000000000005';

SET LOCAL ROLE authenticated;

SELECT pg_temp.act_as('c5000000-0000-4000-8000-000000000001');
SELECT pg_temp.expect_admin('confirmed allowlisted account', true);

SELECT pg_temp.act_as('c5000000-0000-4000-8000-000000000002');
SELECT pg_temp.expect_admin('unconfirmed allowlisted account', false);

SELECT pg_temp.act_as('c5000000-0000-4000-8000-000000000003');
SELECT pg_temp.expect_admin('SSO account with allowlisted email', false);

SELECT pg_temp.act_as('c5000000-0000-4000-8000-000000000004');
SELECT pg_temp.expect_admin('allowlist entry pinned to a different account', false);

SELECT pg_temp.act_as('c5000000-0000-4000-8000-000000000005',
  '{"email":"p01-confirmed@example.test","app_metadata":{"role":"platform_admin"},"user_metadata":{"is_platform_admin":true}}');
SELECT pg_temp.expect_admin('ordinary account with forged profile, metadata and JWT claims', false);

DO $allowlist_writes$
BEGIN
  BEGIN
    INSERT INTO public.platform_admin_allowlist (email, active) VALUES ('p01-ordinary@example.test', true);
    RAISE EXCEPTION 'C01 FAIL: ordinary user wrote the platform-admin allowlist';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.user_profiles SET email = 'p01-confirmed@example.test' WHERE user_id = auth.uid();
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF private.is_platform_admin() THEN
    RAISE EXCEPTION 'C01 FAIL: editing own profile email granted platform admin';
  END IF;
END;
$allowlist_writes$;

RESET ROLE;

-- Confirming the email later does grant the role (the check is live, not cached).
UPDATE auth.users SET email_confirmed_at = now() WHERE id = 'c5000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c5000000-0000-4000-8000-000000000002');
SELECT pg_temp.expect_admin('allowlisted account after confirmation', true);

RESET ROLE;
ROLLBACK;
