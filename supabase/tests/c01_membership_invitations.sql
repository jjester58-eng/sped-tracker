-- N-2 regression tests: membership consent, invitations, account discovery,
-- audit. Fictional districts and people only. Run with psql on a disposable
-- local database after a clean migration rebuild. Everything rolls back.

BEGIN;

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

-- District A: campuses A1, A2. District B: campus B1.
-- People:
--   d1 District A admin          a1 Campus A1 admin
--   d2 District B admin          b1 District B case manager (confirmed email)
--   n1 new hire, confirmed email, no memberships anywhere
--   n2 new hire, UNCONFIRMED email, no memberships
--   x1 unrelated confirmed user
DO $setup$
BEGIN
  INSERT INTO public.districts (id, name, slug) VALUES
    ('c4a00000-0000-4000-8000-00000000000a', 'N2 Test District A', 'n2-test-district-a'),
    ('c4b00000-0000-4000-8000-00000000000b', 'N2 Test District B', 'n2-test-district-b');
  INSERT INTO public.schools (id, district_id, name) VALUES
    ('c4a00000-0000-4000-8000-0000000000a1', 'c4a00000-0000-4000-8000-00000000000a', 'N2 Campus A1'),
    ('c4a00000-0000-4000-8000-0000000000a2', 'c4a00000-0000-4000-8000-00000000000a', 'N2 Campus A2'),
    ('c4b00000-0000-4000-8000-0000000000b1', 'c4b00000-0000-4000-8000-00000000000b', 'N2 Campus B1');
  INSERT INTO public.district_module_entitlements (district_id, module_key, is_enabled, entitlement_source)
  SELECT d, 'case_management', true, 'manual'
  FROM unnest(ARRAY['c4a00000-0000-4000-8000-00000000000a', 'c4b00000-0000-4000-8000-00000000000b']::uuid[]) d;

  INSERT INTO auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at) VALUES
    ('c4000000-0000-4000-8000-0000000000d1', 'authenticated', 'authenticated', 'n2-district-admin-a@example.test', '', now(), now(), now()),
    ('c4000000-0000-4000-8000-0000000000d2', 'authenticated', 'authenticated', 'n2-district-admin-b@example.test', '', now(), now(), now()),
    ('c4000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', 'n2-campus-admin-a1@example.test', '', now(), now(), now()),
    ('c4000000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated', 'n2-cm-b@example.test', '', now(), now(), now()),
    ('c4000000-0000-4000-8000-0000000000e1', 'authenticated', 'authenticated', 'n2-new-hire@example.test', '', now(), now(), now()),
    ('c4000000-0000-4000-8000-0000000000e2', 'authenticated', 'authenticated', 'n2-unconfirmed@example.test', '', NULL, now(), now()),
    ('c4000000-0000-4000-8000-0000000000f1', 'authenticated', 'authenticated', 'n2-unrelated@example.test', '', now(), now(), now());

  INSERT INTO public.user_memberships (id, user_id, district_id, school_id, role, enabled_modules, is_active) VALUES
    ('c4100000-0000-4000-8000-0000000000d1', 'c4000000-0000-4000-8000-0000000000d1', 'c4a00000-0000-4000-8000-00000000000a', NULL, 'district_admin', ARRAY[]::text[], true),
    ('c4100000-0000-4000-8000-0000000000d2', 'c4000000-0000-4000-8000-0000000000d2', 'c4b00000-0000-4000-8000-00000000000b', NULL, 'district_admin', ARRAY[]::text[], true),
    ('c4100000-0000-4000-8000-0000000000a1', 'c4000000-0000-4000-8000-0000000000a1', 'c4a00000-0000-4000-8000-00000000000a', 'c4a00000-0000-4000-8000-0000000000a1', 'school_admin', ARRAY[]::text[], true),
    ('c4100000-0000-4000-8000-0000000000b1', 'c4000000-0000-4000-8000-0000000000b1', 'c4b00000-0000-4000-8000-00000000000b', 'c4b00000-0000-4000-8000-0000000000b1', 'case_manager', ARRAY['case_management'], true);

  -- District B's directory row for its own case manager is linked.
  INSERT INTO public.case_managers (id, school_id, name, email, user_id) VALUES
    ('c4200000-0000-4000-8000-0000000000b1', 'c4b00000-0000-4000-8000-0000000000b1', 'CM B1', 'n2-cm-b@example.test', 'c4000000-0000-4000-8000-0000000000b1');
END;
$setup$;

-- ---------------------------------------------------------------------------
-- 1. Campus admin A1: no consent-free provisioning, no account discovery
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000a1');

DO $campus_admin$
BEGIN
  PERFORM pg_temp.expect_denied('campus admin attaches District B case manager to A1 without consent',
    $$INSERT INTO public.user_memberships (user_id, district_id, school_id, role, enabled_modules)
      VALUES ('c4000000-0000-4000-8000-0000000000b1', 'c4a00000-0000-4000-8000-00000000000a', 'c4a00000-0000-4000-8000-0000000000a1', 'case_manager', ARRAY['case_management'])$$);
  PERFORM pg_temp.expect_denied('campus admin attaches a brand-new account to A1 without consent',
    $$INSERT INTO public.user_memberships (user_id, district_id, school_id, role, enabled_modules)
      VALUES ('c4000000-0000-4000-8000-0000000000e1', 'c4a00000-0000-4000-8000-00000000000a', 'c4a00000-0000-4000-8000-0000000000a1', 'viewer', ARRAY[]::text[])$$);

  -- Account-existence oracle: a directory row with another district's staff
  -- email must not be linked, and must look identical to a non-existent email.
  INSERT INTO public.case_managers (id, school_id, name, email) VALUES
    ('c4200000-0000-4000-8000-0000000000a1', 'c4a00000-0000-4000-8000-0000000000a1', 'Probe existing', 'n2-cm-b@example.test'),
    ('c4200000-0000-4000-8000-0000000000a2', 'c4a00000-0000-4000-8000-0000000000a1', 'Probe missing', 'n2-nobody@example.test');
  PERFORM pg_temp.expect_count('directory row with District B email stays unlinked',
    $$SELECT 1 FROM public.case_managers WHERE id IN ('c4200000-0000-4000-8000-0000000000a1', 'c4200000-0000-4000-8000-0000000000a2') AND user_id IS NOT NULL$$, 0);
  PERFORM pg_temp.expect_denied('campus admin writes a District B user_id into an A1 directory row',
    $$UPDATE public.case_managers SET user_id = 'c4000000-0000-4000-8000-0000000000b1' WHERE id = 'c4200000-0000-4000-8000-0000000000a1'$$,
    'Directory accounts can only be linked to members of this district%');
  PERFORM pg_temp.expect_denied('campus admin inserts a teacher row pre-linked to a non-member',
    $$INSERT INTO public.teachers (school_id, name, user_id) VALUES ('c4a00000-0000-4000-8000-0000000000a1', 'Probe', 'c4000000-0000-4000-8000-0000000000f1')$$,
    'Directory accounts can only be linked to members of this district%');

  -- Invitation rules mirror the membership rules.
  INSERT INTO public.district_invitations (id, district_id, school_id, role, enabled_modules, invited_email)
  VALUES ('c4300000-0000-4000-8000-000000000001', 'c4a00000-0000-4000-8000-00000000000a', 'c4a00000-0000-4000-8000-0000000000a1', 'case_manager', ARRAY['case_management'], '  N2-New-Hire@Example.test ');
  PERFORM pg_temp.expect_count('invitation email normalized and lifecycle forced',
    $$SELECT 1 FROM public.district_invitations WHERE id = 'c4300000-0000-4000-8000-000000000001'
        AND invited_email = 'n2-new-hire@example.test' AND status = 'pending'
        AND invited_by = 'c4000000-0000-4000-8000-0000000000a1' AND accepted_by IS NULL$$, 1);
  PERFORM pg_temp.expect_denied('campus admin invites a school_admin',
    $$INSERT INTO public.district_invitations (district_id, school_id, role, invited_email) VALUES ('c4a00000-0000-4000-8000-00000000000a', 'c4a00000-0000-4000-8000-0000000000a1', 'school_admin', 'x1@example.test')$$);
  PERFORM pg_temp.expect_denied('campus admin invites a district_admin',
    $$INSERT INTO public.district_invitations (district_id, school_id, role, invited_email) VALUES ('c4a00000-0000-4000-8000-00000000000a', NULL, 'district_admin', 'x2@example.test')$$);
  PERFORM pg_temp.expect_denied('campus admin invites with wildcard modules',
    $$INSERT INTO public.district_invitations (district_id, school_id, role, enabled_modules, invited_email) VALUES ('c4a00000-0000-4000-8000-00000000000a', 'c4a00000-0000-4000-8000-0000000000a1', 'viewer', ARRAY['*'], 'x3@example.test')$$);
  PERFORM pg_temp.expect_denied('campus admin invites to campus A2',
    $$INSERT INTO public.district_invitations (district_id, school_id, role, invited_email) VALUES ('c4a00000-0000-4000-8000-00000000000a', 'c4a00000-0000-4000-8000-0000000000a2', 'viewer', 'x4@example.test')$$);
  PERFORM pg_temp.expect_denied('campus admin invites into District B',
    $$INSERT INTO public.district_invitations (district_id, school_id, role, invited_email) VALUES ('c4b00000-0000-4000-8000-00000000000b', 'c4b00000-0000-4000-8000-0000000000b1', 'viewer', 'x5@example.test')$$);
  PERFORM pg_temp.expect_denied('campus admin cannot change an invitation directly',
    $$UPDATE public.district_invitations SET status = 'accepted' WHERE id = 'c4300000-0000-4000-8000-000000000001'$$);
END;
$campus_admin$;

RESET ROLE;

-- An invitation for the unconfirmed account and one that will expire.
INSERT INTO public.district_invitations (id, district_id, school_id, role, invited_email, invited_by, expires_at)
VALUES ('c4300000-0000-4000-8000-000000000002', 'c4a00000-0000-4000-8000-00000000000a', 'c4a00000-0000-4000-8000-0000000000a1', 'viewer', 'n2-unconfirmed@example.test', NULL, now() + interval '1 day');
UPDATE public.district_invitations SET invited_by = 'c4000000-0000-4000-8000-0000000000a1' WHERE id = 'c4300000-0000-4000-8000-000000000002';

-- ---------------------------------------------------------------------------
-- 2. District B admin cannot see or act on District A invitations
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000d2');

DO $district_b$
BEGIN
  PERFORM pg_temp.expect_count('District B admin sees no District A invitations',
    $$SELECT 1 FROM public.district_invitations WHERE district_id = 'c4a00000-0000-4000-8000-00000000000a'$$, 0);
  PERFORM pg_temp.expect_count('District B admin sees no District A audit events',
    $$SELECT 1 FROM public.membership_audit_events WHERE district_id = 'c4a00000-0000-4000-8000-00000000000a'$$, 0);
  PERFORM pg_temp.expect_denied('District B admin revokes a District A invitation',
    $$SELECT public.revoke_district_invitation('c4300000-0000-4000-8000-000000000001')$$, 'Invitation not found%');
  PERFORM pg_temp.expect_denied('District B admin accepts a District A invitation',
    $$SELECT public.accept_district_invitation('c4300000-0000-4000-8000-000000000001')$$, 'Invitation not found%');
  PERFORM pg_temp.expect_denied('District B admin writes an audit event',
    $$INSERT INTO public.membership_audit_events (event_type, district_id) VALUES ('membership_created', 'c4a00000-0000-4000-8000-00000000000a')$$);
END;
$district_b$;

-- ---------------------------------------------------------------------------
-- 3. Acceptance rules
-- ---------------------------------------------------------------------------
SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000f1');
DO $wrong_user$
BEGIN
  PERFORM pg_temp.expect_denied('unrelated confirmed user accepts someone else''s invitation',
    $$SELECT public.accept_district_invitation('c4300000-0000-4000-8000-000000000001')$$, 'Invitation not found%');
  PERFORM pg_temp.expect_count('unrelated user lists no invitations', $$SELECT * FROM public.list_my_district_invitations()$$, 0);
END;
$wrong_user$;

SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000e2');
DO $unconfirmed$
BEGIN
  PERFORM pg_temp.expect_denied('unconfirmed email accepts matching invitation',
    $$SELECT public.accept_district_invitation('c4300000-0000-4000-8000-000000000002')$$, 'Confirm your email address%');
  PERFORM pg_temp.expect_count('unconfirmed user lists no invitations', $$SELECT * FROM public.list_my_district_invitations()$$, 0);
END;
$unconfirmed$;

-- Make invitation 2 expired, then confirm the account: still refused.
RESET ROLE;
ALTER TABLE public.district_invitations DROP CONSTRAINT district_invitations_expiry_window;
UPDATE public.district_invitations SET created_at = now() - interval '20 days', expires_at = now() - interval '1 second'
 WHERE id = 'c4300000-0000-4000-8000-000000000002';
UPDATE auth.users SET email_confirmed_at = now() WHERE id = 'c4000000-0000-4000-8000-0000000000e2';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000e2');
DO $expired$
BEGIN
  PERFORM pg_temp.expect_denied('expired invitation accepted',
    $$SELECT public.accept_district_invitation('c4300000-0000-4000-8000-000000000002')$$, 'This invitation is no longer valid%');
END;
$expired$;

-- The invited new hire accepts.
SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000e1');
DO $accept$
DECLARE v_membership uuid;
BEGIN
  PERFORM pg_temp.expect_count('new hire sees exactly their invitation', $$SELECT * FROM public.list_my_district_invitations()$$, 1);
  v_membership := public.accept_district_invitation('c4300000-0000-4000-8000-000000000001');
  PERFORM pg_temp.expect_count('accepted membership is active and scoped to A1',
    format($$SELECT 1 FROM public.user_memberships WHERE id = %L AND user_id = auth.uid()
             AND district_id = 'c4a00000-0000-4000-8000-00000000000a' AND school_id = 'c4a00000-0000-4000-8000-0000000000a1'
             AND role = 'case_manager' AND is_active$$, v_membership), 1);
  PERFORM pg_temp.expect_denied('accepting the same invitation twice',
    $$SELECT public.accept_district_invitation('c4300000-0000-4000-8000-000000000001')$$, 'This invitation is no longer valid%');
  PERFORM pg_temp.expect_count('new hire still has no District B access', $$SELECT 1 FROM public.schools WHERE district_id = 'c4b00000-0000-4000-8000-00000000000b'$$, 0);
END;
$accept$;

-- ---------------------------------------------------------------------------
-- 4. After consent: ordinary administration of an existing member works
-- ---------------------------------------------------------------------------
SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000d1');
DO $after_consent$
BEGIN
  INSERT INTO public.user_memberships (user_id, district_id, school_id, role, enabled_modules)
  VALUES ('c4000000-0000-4000-8000-0000000000e1', 'c4a00000-0000-4000-8000-00000000000a', 'c4a00000-0000-4000-8000-0000000000a2', 'viewer', ARRAY[]::text[]);
  PERFORM pg_temp.expect_denied('district admin hands the new membership to another person',
    $$UPDATE public.user_memberships SET user_id = 'c4000000-0000-4000-8000-0000000000f1' WHERE user_id = 'c4000000-0000-4000-8000-0000000000e1' AND school_id = 'c4a00000-0000-4000-8000-0000000000a2'$$,
    'Membership user is immutable%');
  UPDATE public.user_memberships SET is_active = false
   WHERE user_id = 'c4000000-0000-4000-8000-0000000000e1' AND school_id = 'c4a00000-0000-4000-8000-0000000000a2';

  -- A directory row for a confirmed district member links automatically.
  INSERT INTO public.case_managers (id, school_id, name, email) VALUES
    ('c4200000-0000-4000-8000-0000000000a3', 'c4a00000-0000-4000-8000-0000000000a2', 'New hire at A2', 'n2-new-hire@example.test');
  PERFORM pg_temp.expect_count('directory row for a district member links',
    $$SELECT 1 FROM public.case_managers WHERE id = 'c4200000-0000-4000-8000-0000000000a3' AND user_id = 'c4000000-0000-4000-8000-0000000000e1'$$, 1);

  -- Revoke flow.
  INSERT INTO public.district_invitations (id, district_id, school_id, role, invited_email)
  VALUES ('c4300000-0000-4000-8000-000000000003', 'c4a00000-0000-4000-8000-00000000000a', NULL, 'district_admin', 'n2-unrelated@example.test');
  PERFORM public.revoke_district_invitation('c4300000-0000-4000-8000-000000000003');

  -- Audit trail for District A.
  PERFORM pg_temp.expect_count('audit: invitation created', $$SELECT 1 FROM public.membership_audit_events WHERE invitation_id = 'c4300000-0000-4000-8000-000000000001' AND event_type = 'invitation_created'$$, 1);
  PERFORM pg_temp.expect_count('audit: invitation accepted', $$SELECT 1 FROM public.membership_audit_events WHERE invitation_id = 'c4300000-0000-4000-8000-000000000001' AND event_type = 'invitation_accepted' AND actor_user_id = 'c4000000-0000-4000-8000-0000000000e1'$$, 1);
  PERFORM pg_temp.expect_count('audit: membership created x2', $$SELECT 1 FROM public.membership_audit_events WHERE subject_user_id = 'c4000000-0000-4000-8000-0000000000e1' AND event_type = 'membership_created'$$, 2);
  PERFORM pg_temp.expect_count('audit: membership deactivated', $$SELECT 1 FROM public.membership_audit_events WHERE subject_user_id = 'c4000000-0000-4000-8000-0000000000e1' AND event_type = 'membership_deactivated' AND actor_user_id = 'c4000000-0000-4000-8000-0000000000d1'$$, 1);
  PERFORM pg_temp.expect_count('audit: invitation revoked', $$SELECT 1 FROM public.membership_audit_events WHERE invitation_id = 'c4300000-0000-4000-8000-000000000003' AND event_type = 'invitation_revoked'$$, 1);
  PERFORM pg_temp.expect_denied('district admin edits an audit event',
    $$UPDATE public.membership_audit_events SET event_type = 'membership_updated' WHERE district_id = 'c4a00000-0000-4000-8000-00000000000a'$$);
END;
$after_consent$;

-- The audit log is append-only even for service_role, which keeps table
-- privileges that authenticated users do not have.
RESET ROLE;
SET LOCAL ROLE service_role;
DO $audit_service_role$
BEGIN
  PERFORM pg_temp.expect_denied('service_role edits an audit event',
    $$UPDATE public.membership_audit_events SET details = '{}'::jsonb WHERE district_id = 'c4a00000-0000-4000-8000-00000000000a'$$,
    'membership_audit_events is append-only%');
  PERFORM pg_temp.expect_denied('service_role deletes audit events',
    $$DELETE FROM public.membership_audit_events WHERE district_id = 'c4a00000-0000-4000-8000-00000000000a'$$,
    'membership_audit_events is append-only%');
END;
$audit_service_role$;
RESET ROLE;
SET LOCAL ROLE authenticated;

-- Revoked invitation cannot be accepted.
SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000f1');
DO $revoked$
BEGIN
  PERFORM pg_temp.expect_denied('revoked invitation accepted',
    $$SELECT public.accept_district_invitation('c4300000-0000-4000-8000-000000000003')$$, 'This invitation is no longer valid%');
END;
$revoked$;

-- ---------------------------------------------------------------------------
-- 5. Multi-district employment by consent; inviter authority re-checked
-- ---------------------------------------------------------------------------
SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000d2');
INSERT INTO public.district_invitations (id, district_id, school_id, role, enabled_modules, invited_email)
VALUES ('c4300000-0000-4000-8000-000000000004', 'c4b00000-0000-4000-8000-00000000000b', 'c4b00000-0000-4000-8000-0000000000b1', 'viewer', ARRAY[]::text[], 'n2-new-hire@example.test');

-- The inviter loses authority before acceptance.
RESET ROLE;
UPDATE public.user_memberships SET is_active = false WHERE id = 'c4100000-0000-4000-8000-0000000000d2';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000e1');
DO $stale_inviter$
BEGIN
  PERFORM pg_temp.expect_denied('invitation accepted after inviter lost authority',
    $$SELECT public.accept_district_invitation('c4300000-0000-4000-8000-000000000004')$$, 'The inviting administrator no longer has authority%');
END;
$stale_inviter$;

RESET ROLE;
UPDATE public.user_memberships SET is_active = true WHERE id = 'c4100000-0000-4000-8000-0000000000d2';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000e1');
DO $multi_district$
BEGIN
  PERFORM public.accept_district_invitation('c4300000-0000-4000-8000-000000000004');
  PERFORM pg_temp.expect_count('multi-district member sees both districts', $$SELECT DISTINCT district_id FROM public.user_memberships WHERE user_id = auth.uid() AND is_active$$, 2);
END;
$multi_district$;

SELECT pg_temp.act_as('c4000000-0000-4000-8000-0000000000d1');
DO $no_cross_visibility$
BEGIN
  PERFORM pg_temp.expect_count('District A admin sees none of the person''s District B memberships',
    $$SELECT 1 FROM public.user_memberships WHERE district_id = 'c4b00000-0000-4000-8000-00000000000b'$$, 0);
  PERFORM pg_temp.expect_count('District A admin sees no District B invitations',
    $$SELECT 1 FROM public.district_invitations WHERE district_id = 'c4b00000-0000-4000-8000-00000000000b'$$, 0);
END;
$no_cross_visibility$;

RESET ROLE;
ROLLBACK;
