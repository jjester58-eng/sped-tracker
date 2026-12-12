-- N-2: membership consent, invitations, account-discovery protection and audit.
--
-- Before this migration:
--   * any district or campus admin could insert a membership for any existing
--     user_id, so a person could be attached to a district without knowing;
--   * staff-directory email triggers linked directory rows to ANY auth account
--     with that email, in any district, and returned the account's user_id to
--     the admin (a cross-tenant account-existence oracle);
--   * an admin could swap a membership's user_id to hand a seat to someone else;
--   * nothing recorded who granted or changed a membership.
--
-- After this migration:
--   1. A person's FIRST membership in a district can only come from an
--      invitation that the person accepts while signed in with a confirmed
--      email address matching the invitation. Admins may still add further
--      campus/role memberships for people who already belong to their district.
--      Platform administrators keep direct provisioning (district bootstrap).
--   2. Invitations are created under exactly the same rules that govern direct
--      membership writes, and the inviter's authority is re-checked at
--      acceptance time.
--   3. Directory rows link to an account only when that account already holds a
--      membership in the directory row's district. Admins can no longer learn
--      whether an email has an account elsewhere, or attach arbitrary user_ids.
--   4. membership.user_id is immutable.
--   5. Invitation and membership events are written to an append-only log.
--
-- Multi-district employment remains supported: each district invites the
-- person separately and each membership is accepted and scoped independently.

-- ---------------------------------------------------------------------------
-- Identity and authority helpers
-- ---------------------------------------------------------------------------

-- Platform-admin check for an explicit user (used where auth.uid() is not the
-- actor, e.g. re-checking an inviter during acceptance). Same rule as
-- private.is_platform_admin(); P-01 tightens both together.
CREATE OR REPLACE FUNCTION private.is_platform_admin_user(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM auth.users u
    JOIN public.platform_admin_allowlist a
      ON lower(a.email) = lower(u.email)
    WHERE u.id = p_user_id
      AND a.active = true
  );
$function$;

REVOKE ALL ON FUNCTION private.is_platform_admin_user(uuid) FROM PUBLIC, anon, authenticated;

-- Module keys a campus administrator may grant (unchanged from C-01).
CREATE OR REPLACE FUNCTION private.campus_grantable_modules()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
  SELECT ARRAY[
    'student_management',
    'student_portal',
    'student_data', -- legacy data-entry membership key
    'scheduler',    -- legacy scheduling membership key
    'scheduling',
    'course_planning',
    'case_management',
    'inclusion',
    'graduation_tracking',
    'data_entry',
    'reporting',
    'ai_assistants'
  ]::text[];
$function$;

REVOKE ALL ON FUNCTION private.campus_grantable_modules() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.campus_grantable_modules() TO authenticated;

-- Could p_actor grant this membership scope? Mirrors the C-01 membership
-- policies. Not granted to clients: it accepts an arbitrary actor id.
CREATE OR REPLACE FUNCTION private.can_grant_membership_as(
  p_actor uuid,
  p_district_id uuid,
  p_school_id uuid,
  p_role text,
  p_modules text[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    p_actor IS NOT NULL
    AND p_district_id IS NOT NULL
    AND p_role IS NOT NULL
    AND (p_school_id IS NULL OR EXISTS (
      SELECT 1 FROM public.schools s
      WHERE s.id = p_school_id AND s.district_id = p_district_id
    ))
    AND (
      private.is_platform_admin_user(p_actor)
      OR EXISTS (
        SELECT 1 FROM public.user_memberships m
        WHERE m.user_id = p_actor
          AND m.district_id = p_district_id
          AND m.school_id IS NULL
          AND m.role = 'district_admin'
          AND m.is_active = true
      )
      OR (
        p_school_id IS NOT NULL
        AND p_role NOT IN ('district_admin', 'school_admin')
        AND COALESCE(p_modules, ARRAY[]::text[]) <@ private.campus_grantable_modules()
        AND EXISTS (
          SELECT 1 FROM public.user_memberships m
          WHERE m.user_id = p_actor
            AND m.district_id = p_district_id
            AND m.school_id = p_school_id
            AND m.role = 'school_admin'
            AND m.is_active = true
        )
      )
    );
$function$;

REVOKE ALL ON FUNCTION private.can_grant_membership_as(uuid, uuid, uuid, text, text[]) FROM PUBLIC, anon, authenticated;

-- Caller-bound wrapper usable from RLS policies.
CREATE OR REPLACE FUNCTION private.can_grant_membership(
  p_district_id uuid,
  p_school_id uuid,
  p_role text,
  p_modules text[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT private.can_grant_membership_as((SELECT auth.uid()), p_district_id, p_school_id, p_role, p_modules);
$function$;

REVOKE ALL ON FUNCTION private.can_grant_membership(uuid, uuid, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_grant_membership(uuid, uuid, text, text[]) TO authenticated;

-- Does p_user already belong (any membership, active or not) to p_district?
-- Answers only for districts the caller administers, so it cannot be used to
-- probe other districts.
CREATE OR REPLACE FUNCTION private.is_existing_district_member(p_user_id uuid, p_district_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    (
      private.is_platform_admin()
      OR private.is_district_admin(p_district_id)
      OR EXISTS (
        SELECT 1 FROM public.user_memberships a
        WHERE a.user_id = (SELECT auth.uid())
          AND a.district_id = p_district_id
          AND a.role = 'school_admin'
          AND a.is_active = true
      )
    )
    AND EXISTS (
      SELECT 1 FROM public.user_memberships m
      WHERE m.user_id = p_user_id
        AND m.district_id = p_district_id
    );
$function$;

REVOKE ALL ON FUNCTION private.is_existing_district_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_existing_district_member(uuid, uuid) TO authenticated;

-- Internal: any membership of p_user in p_district (no caller restriction).
CREATE OR REPLACE FUNCTION private.user_belongs_to_district(p_user_id uuid, p_district_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_memberships m
    WHERE m.user_id = p_user_id AND m.district_id = p_district_id
  );
$function$;

REVOKE ALL ON FUNCTION private.user_belongs_to_district(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Append-only audit log
-- ---------------------------------------------------------------------------

CREATE TABLE public.membership_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid,
  event_type text NOT NULL CHECK (event_type IN (
    'invitation_created',
    'invitation_accepted',
    'invitation_revoked',
    'membership_created',
    'membership_updated',
    'membership_activated',
    'membership_deactivated',
    'membership_deleted'
  )),
  district_id uuid NOT NULL,
  school_id uuid,
  membership_id uuid,
  invitation_id uuid,
  subject_user_id uuid,
  subject_email text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- No foreign keys on purpose: audit rows must outlive the rows they describe.
CREATE INDEX membership_audit_events_district_idx
  ON public.membership_audit_events (district_id, occurred_at DESC);

ALTER TABLE public.membership_audit_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.membership_audit_events FROM anon, authenticated;
GRANT SELECT ON public.membership_audit_events TO authenticated;

CREATE POLICY membership_audit_events_read
  ON public.membership_audit_events
  FOR SELECT TO authenticated
  USING (private.is_platform_admin() OR private.is_district_admin(district_id));

CREATE OR REPLACE FUNCTION private.prevent_audit_event_changes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'membership_audit_events is append-only' USING ERRCODE = '42501';
END;
$function$;

REVOKE ALL ON FUNCTION private.prevent_audit_event_changes() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER membership_audit_events_append_only
  BEFORE UPDATE OR DELETE ON public.membership_audit_events
  FOR EACH ROW EXECUTE FUNCTION private.prevent_audit_event_changes();

CREATE OR REPLACE FUNCTION private.write_membership_audit_event(
  p_event_type text,
  p_district_id uuid,
  p_school_id uuid,
  p_membership_id uuid,
  p_invitation_id uuid,
  p_subject_user_id uuid,
  p_subject_email text,
  p_details jsonb
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  INSERT INTO public.membership_audit_events
    (actor_user_id, event_type, district_id, school_id, membership_id,
     invitation_id, subject_user_id, subject_email, details)
  VALUES
    ((SELECT auth.uid()), p_event_type, p_district_id, p_school_id, p_membership_id,
     p_invitation_id, p_subject_user_id, p_subject_email, COALESCE(p_details, '{}'::jsonb));
$function$;

REVOKE ALL ON FUNCTION private.write_membership_audit_event(text, uuid, uuid, uuid, uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.audit_membership_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_event text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.write_membership_audit_event(
      'membership_created', NEW.district_id, NEW.school_id, NEW.id, NULL, NEW.user_id, NULL,
      jsonb_build_object('new', to_jsonb(NEW)));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    v_event := CASE
      WHEN OLD.is_active AND NOT NEW.is_active THEN 'membership_deactivated'
      WHEN NOT OLD.is_active AND NEW.is_active THEN 'membership_activated'
      ELSE 'membership_updated'
    END;
    PERFORM private.write_membership_audit_event(
      v_event, NEW.district_id, NEW.school_id, NEW.id, NULL, NEW.user_id, NULL,
      jsonb_build_object('old', to_jsonb(OLD), 'new', to_jsonb(NEW)));
    RETURN NEW;
  ELSE
    PERFORM private.write_membership_audit_event(
      'membership_deleted', OLD.district_id, OLD.school_id, OLD.id, NULL, OLD.user_id, NULL,
      jsonb_build_object('old', to_jsonb(OLD)));
    RETURN OLD;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION private.audit_membership_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER audit_membership_change
  AFTER INSERT OR UPDATE OR DELETE ON public.user_memberships
  FOR EACH ROW EXECUTE FUNCTION private.audit_membership_change();

-- ---------------------------------------------------------------------------
-- Membership identity is immutable; first membership requires consent
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.prevent_membership_user_reassignment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Membership user is immutable; invite the other person instead.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.prevent_membership_user_reassignment() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER prevent_membership_user_reassignment
  BEFORE UPDATE OF user_id ON public.user_memberships
  FOR EACH ROW EXECUTE FUNCTION private.prevent_membership_user_reassignment();

-- Same rules as C-01, plus: the person must already belong to the district.
-- New people join through public.accept_district_invitation().
DROP POLICY IF EXISTS memberships_district_admin_manage ON public.user_memberships;
DROP POLICY IF EXISTS memberships_school_admin_manage ON public.user_memberships;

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
    AND private.is_existing_district_member(user_id, district_id)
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
    AND COALESCE(enabled_modules, ARRAY[]::text[]) <@ private.campus_grantable_modules()
    AND private.is_existing_district_member(user_id, district_id)
  );

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------

CREATE TABLE public.district_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id uuid NOT NULL REFERENCES public.districts (id) ON DELETE CASCADE,
  school_id uuid,
  role text NOT NULL CHECK (role IN (
    'district_admin', 'school_admin', 'case_manager', 'data_entry',
    'scheduler', 'inclusion_support', 'viewer'
  )),
  enabled_modules text[] NOT NULL DEFAULT ARRAY[]::text[],
  invited_email text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  invited_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  accepted_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  accepted_at timestamptz,
  membership_id uuid REFERENCES public.user_memberships (id) ON DELETE SET NULL,
  revoked_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT district_invitations_school_district_fkey
    FOREIGN KEY (school_id, district_id)
    REFERENCES public.schools (id, district_id)
    ON DELETE CASCADE,
  CONSTRAINT district_invitations_email_check
    CHECK (invited_email = lower(btrim(invited_email))
           AND invited_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  CONSTRAINT district_invitations_modules_no_null
    CHECK (array_position(enabled_modules, NULL) IS NULL),
  CONSTRAINT district_invitations_district_admin_scope
    CHECK (role <> 'district_admin' OR school_id IS NULL),
  CONSTRAINT district_invitations_school_admin_scope
    CHECK (role <> 'school_admin' OR school_id IS NOT NULL),
  CONSTRAINT district_invitations_expiry_window
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '30 days')
);

CREATE UNIQUE INDEX district_invitations_one_pending
  ON public.district_invitations (
    district_id,
    COALESCE(school_id, '00000000-0000-0000-0000-000000000000'::uuid),
    role,
    invited_email
  )
  WHERE status = 'pending';

ALTER TABLE public.district_invitations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.district_invitations FROM anon, authenticated;
GRANT SELECT, INSERT ON public.district_invitations TO authenticated;

-- Administrators see invitations they could have issued. Invitees use
-- public.list_my_district_invitations() instead.
CREATE POLICY district_invitations_admin_read
  ON public.district_invitations
  FOR SELECT TO authenticated
  USING (private.can_grant_membership(district_id, school_id, role, enabled_modules));

CREATE POLICY district_invitations_admin_insert
  ON public.district_invitations
  FOR INSERT TO authenticated
  WITH CHECK (private.can_grant_membership(district_id, school_id, role, enabled_modules));

-- Clients may not pre-fill lifecycle fields.
CREATE OR REPLACE FUNCTION private.prepare_district_invitation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  NEW.invited_email := lower(btrim(NEW.invited_email));
  NEW.status := 'pending';
  NEW.invited_by := (SELECT auth.uid());
  NEW.accepted_by := NULL;
  NEW.accepted_at := NULL;
  NEW.membership_id := NULL;
  NEW.revoked_by := NULL;
  NEW.revoked_at := NULL;
  NEW.created_at := now();
  IF NEW.expires_at IS NULL THEN
    NEW.expires_at := now() + interval '14 days';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.prepare_district_invitation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER prepare_district_invitation
  BEFORE INSERT ON public.district_invitations
  FOR EACH ROW EXECUTE FUNCTION private.prepare_district_invitation();

CREATE TRIGGER zz_enforce_record_tenancy
  BEFORE UPDATE ON public.district_invitations
  FOR EACH ROW EXECUTE FUNCTION private.enforce_record_tenancy();

CREATE OR REPLACE FUNCTION private.audit_invitation_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  PERFORM private.write_membership_audit_event(
    'invitation_created', NEW.district_id, NEW.school_id, NULL, NEW.id, NULL, NEW.invited_email,
    jsonb_build_object('role', NEW.role, 'enabled_modules', NEW.enabled_modules, 'expires_at', NEW.expires_at));
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.audit_invitation_created() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER audit_invitation_created
  AFTER INSERT ON public.district_invitations
  FOR EACH ROW EXECUTE FUNCTION private.audit_invitation_created();

-- Pending, unexpired invitations addressed to the caller's confirmed email.
CREATE OR REPLACE FUNCTION public.list_my_district_invitations()
RETURNS TABLE (
  invitation_id uuid,
  district_name text,
  school_name text,
  role text,
  enabled_modules text[],
  expires_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT i.id, d.name, s.name, i.role, i.enabled_modules, i.expires_at
  FROM auth.users u
  JOIN public.district_invitations i
    ON i.invited_email = lower(u.email)
  JOIN public.districts d ON d.id = i.district_id
  LEFT JOIN public.schools s ON s.id = i.school_id
  WHERE u.id = (SELECT auth.uid())
    AND u.email_confirmed_at IS NOT NULL
    AND i.status = 'pending'
    AND i.expires_at > now()
  ORDER BY i.created_at;
$function$;

REVOKE ALL ON FUNCTION public.list_my_district_invitations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_district_invitations() TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_district_invitation(p_invitation_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_email text;
  v_confirmed timestamptz;
  v_inv public.district_invitations%ROWTYPE;
  v_membership_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to accept an invitation.' USING ERRCODE = '42501';
  END IF;

  SELECT lower(u.email), u.email_confirmed_at INTO v_email, v_confirmed
  FROM auth.users u WHERE u.id = v_uid;

  IF v_email IS NULL OR v_confirmed IS NULL THEN
    RAISE EXCEPTION 'Confirm your email address before accepting an invitation.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM public.district_invitations i
  WHERE i.id = p_invitation_id
  FOR UPDATE;

  -- One message for "missing" and "not yours" so ids cannot be probed.
  IF NOT FOUND OR v_inv.invited_email <> v_email THEN
    RAISE EXCEPTION 'Invitation not found.' USING ERRCODE = '42501';
  END IF;

  IF v_inv.status <> 'pending' OR v_inv.expires_at <= now() THEN
    RAISE EXCEPTION 'This invitation is no longer valid.' USING ERRCODE = '42501';
  END IF;

  IF NOT private.can_grant_membership_as(
       v_inv.invited_by, v_inv.district_id, v_inv.school_id, v_inv.role, v_inv.enabled_modules) THEN
    RAISE EXCEPTION 'The inviting administrator no longer has authority to grant this access.' USING ERRCODE = '42501';
  END IF;

  SELECT m.id INTO v_membership_id
  FROM public.user_memberships m
  WHERE m.user_id = v_uid
    AND m.district_id = v_inv.district_id
    AND m.role = v_inv.role
    AND m.school_id IS NOT DISTINCT FROM v_inv.school_id
  FOR UPDATE;

  IF v_membership_id IS NULL THEN
    INSERT INTO public.user_memberships (user_id, district_id, school_id, role, enabled_modules, is_active)
    VALUES (v_uid, v_inv.district_id, v_inv.school_id, v_inv.role, v_inv.enabled_modules, true)
    RETURNING id INTO v_membership_id;
  ELSE
    UPDATE public.user_memberships
       SET is_active = true,
           enabled_modules = v_inv.enabled_modules
     WHERE id = v_membership_id;
  END IF;

  UPDATE public.district_invitations
     SET status = 'accepted',
         accepted_by = v_uid,
         accepted_at = now(),
         membership_id = v_membership_id
   WHERE id = v_inv.id;

  -- Link this district's directory rows that carry the accepted email.
  UPDATE public.case_managers c SET user_id = v_uid
   WHERE c.user_id IS NULL AND lower(c.email) = v_email
     AND c.school_id IN (SELECT s.id FROM public.schools s WHERE s.district_id = v_inv.district_id);
  UPDATE public.teachers t SET user_id = v_uid
   WHERE t.user_id IS NULL AND lower(t.email) = v_email
     AND t.school_id IN (SELECT s.id FROM public.schools s WHERE s.district_id = v_inv.district_id);
  UPDATE public.data_entry_people p SET user_id = v_uid
   WHERE p.user_id IS NULL AND lower(p.email) = v_email
     AND p.school_id IN (SELECT s.id FROM public.schools s WHERE s.district_id = v_inv.district_id);

  PERFORM private.write_membership_audit_event(
    'invitation_accepted', v_inv.district_id, v_inv.school_id, v_membership_id, v_inv.id, v_uid, v_email,
    jsonb_build_object('role', v_inv.role, 'enabled_modules', v_inv.enabled_modules, 'invited_by', v_inv.invited_by));

  RETURN v_membership_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.accept_district_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_district_invitation(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_district_invitation(p_invitation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_inv public.district_invitations%ROWTYPE;
BEGIN
  SELECT * INTO v_inv
  FROM public.district_invitations i
  WHERE i.id = p_invitation_id
  FOR UPDATE;

  IF NOT FOUND OR NOT private.can_grant_membership(
       v_inv.district_id, v_inv.school_id, v_inv.role, v_inv.enabled_modules) THEN
    RAISE EXCEPTION 'Invitation not found.' USING ERRCODE = '42501';
  END IF;

  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending invitations can be revoked.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.district_invitations
     SET status = 'revoked', revoked_by = (SELECT auth.uid()), revoked_at = now()
   WHERE id = v_inv.id;

  PERFORM private.write_membership_audit_event(
    'invitation_revoked', v_inv.district_id, v_inv.school_id, NULL, v_inv.id, NULL, v_inv.invited_email,
    '{}'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.revoke_district_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_district_invitation(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Staff-directory account linking: district members only
-- ---------------------------------------------------------------------------

-- Account with a confirmed email that already belongs to the district.
CREATE OR REPLACE FUNCTION private.find_district_member_by_email(p_school_id uuid, p_email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT u.id
  FROM public.schools s
  JOIN public.user_memberships m ON m.district_id = s.district_id
  JOIN auth.users u ON u.id = m.user_id
  WHERE s.id = p_school_id
    AND p_email IS NOT NULL
    AND lower(u.email) = lower(btrim(p_email))
    AND u.email_confirmed_at IS NOT NULL
  ORDER BY u.created_at
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION private.find_district_member_by_email(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.link_case_manager_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_user_id uuid;
BEGIN
  v_user_id := private.find_district_member_by_email(NEW.school_id, NEW.email);
  IF v_user_id IS NOT NULL THEN
    UPDATE public.case_managers SET user_id = v_user_id
     WHERE id = NEW.id AND user_id IS NULL;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.link_teacher_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_user_id uuid;
BEGIN
  v_user_id := private.find_district_member_by_email(NEW.school_id, NEW.email);
  IF v_user_id IS NOT NULL THEN
    UPDATE public.teachers SET user_id = v_user_id
     WHERE id = NEW.id AND user_id IS NULL;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.link_data_entry_person_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_user_id uuid;
BEGIN
  v_user_id := private.find_district_member_by_email(NEW.school_id, NEW.email);
  IF v_user_id IS NOT NULL THEN
    UPDATE public.data_entry_people SET user_id = v_user_id
     WHERE id = NEW.id AND user_id IS NULL;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.link_case_manager_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.link_teacher_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.link_data_entry_person_auth_user() FROM PUBLIC, anon, authenticated;

-- Explicit user_id writes must name a member of the row's district.
CREATE OR REPLACE FUNCTION private.require_directory_user_is_district_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_district uuid;
BEGIN
  IF NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id THEN
    RETURN NEW;
  END IF;

  SELECT s.district_id INTO v_district FROM public.schools s WHERE s.id = NEW.school_id;

  IF v_district IS NULL OR NOT private.user_belongs_to_district(NEW.user_id, v_district) THEN
    RAISE EXCEPTION 'Directory accounts can only be linked to members of this district.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.require_directory_user_is_district_member() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER require_directory_user_is_district_member
  BEFORE INSERT OR UPDATE OF user_id ON public.case_managers
  FOR EACH ROW EXECUTE FUNCTION private.require_directory_user_is_district_member();
CREATE TRIGGER require_directory_user_is_district_member
  BEFORE INSERT OR UPDATE OF user_id ON public.teachers
  FOR EACH ROW EXECUTE FUNCTION private.require_directory_user_is_district_member();
CREATE TRIGGER require_directory_user_is_district_member
  BEFORE INSERT OR UPDATE OF user_id ON public.data_entry_people
  FOR EACH ROW EXECUTE FUNCTION private.require_directory_user_is_district_member();

-- Signing up no longer links directory rows in every district. Linking happens
-- when the person accepts an invitation, or when a directory row is created or
-- edited for someone who already belongs to that district.
CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  INSERT INTO public.user_profiles (user_id, email, display_name)
  VALUES (
    NEW.id,
    lower(NEW.email),
    coalesce(
      nullif(NEW.raw_user_meta_data ->> 'full_name', ''),
      nullif(NEW.raw_user_meta_data ->> 'name', '')
    )
  )
  ON CONFLICT (user_id) DO UPDATE
    SET email = EXCLUDED.email,
        display_name = coalesce(public.user_profiles.display_name, EXCLUDED.display_name);
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
