-- P-01: platform-administrator status must rest on a confirmed identity.
--
-- Before: any auth.users row whose email matched an active allowlist entry was
-- a platform administrator, even if that email had never been confirmed. With
-- email confirmation disabled, or an identity provider that returns unverified
-- emails, registering an allowlisted address granted access to every district.
--
-- After:
--   * the matching auth user must have email_confirmed_at set;
--   * SSO-provisioned users (which may share an email with another account) are
--     not matched by email;
--   * an allowlist entry may be pinned to one user_id; when pinned, only that
--     account qualifies even if another account presents the same email.
-- Profile data (public.user_profiles, raw_user_meta_data, JWT claims) is never
-- consulted. This only narrows who qualifies; it removes no existing check.

ALTER TABLE public.platform_admin_allowlist
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users (id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS platform_admin_allowlist_user_id_unique
  ON public.platform_admin_allowlist (user_id)
  WHERE user_id IS NOT NULL;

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
      AND u.email_confirmed_at IS NOT NULL
      AND COALESCE(u.is_sso_user, false) = false
      AND (a.user_id IS NULL OR a.user_id = u.id)
  );
$function$;

REVOKE ALL ON FUNCTION private.is_platform_admin_user(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT private.is_platform_admin_user((SELECT auth.uid()));
$function$;

REVOKE ALL ON FUNCTION private.is_platform_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_platform_admin() TO authenticated;
