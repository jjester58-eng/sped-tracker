
ALTER TABLE public.user_memberships
  DROP CONSTRAINT IF EXISTS user_memberships_role_check;

ALTER TABLE public.user_memberships
  ADD CONSTRAINT user_memberships_role_check
  CHECK (role = ANY (ARRAY[
    'district_admin'::text,
    'school_admin'::text,
    'case_manager'::text,
    'teacher'::text,
    'paraprofessional'::text,
    'data_entry'::text,
    'scheduler'::text,
    'inclusion_support'::text,
    'viewer'::text
  ]));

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

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.handle_new_auth_user();

INSERT INTO public.user_profiles (user_id, email, display_name)
SELECT
  u.id,
  lower(u.email),
  coalesce(
    nullif(u.raw_user_meta_data ->> 'full_name', ''),
    nullif(u.raw_user_meta_data ->> 'name', '')
  )
FROM auth.users u
JOIN public.platform_admin_allowlist a
  ON lower(a.email) = lower(u.email)
 AND a.active = true
ON CONFLICT (user_id) DO NOTHING;
