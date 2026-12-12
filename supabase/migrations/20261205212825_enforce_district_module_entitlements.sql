
create or replace function private.has_district_module_access(
  p_district_id uuid,
  p_module text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    p_module is not null
    and exists (
      select 1
      from public.district_module_entitlements e
      where e.district_id = p_district_id
        and e.module_key = case p_module
          when 'scheduler' then 'scheduling'
          when 'student_data' then 'student_management'
          else p_module
        end
        and e.is_enabled = true
        and (e.starts_at is null or e.starts_at <= now())
        and (e.ends_at is null or e.ends_at > now())
    );
$function$;

create or replace function private.has_school_access(
  p_school_id uuid,
  p_module text default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    private.is_platform_admin()
    or exists (
      select 1
      from public.schools s
      join public.user_memberships m
        on m.district_id = s.district_id
       and (m.school_id = s.id or m.school_id is null)
      where s.id = p_school_id
        and s.is_active = true
        and m.user_id = (select auth.uid())
        and m.is_active = true
        and (
          p_module is null
          or (
            private.has_district_module_access(s.district_id, p_module)
            and (
              m.role in ('district_admin','school_admin')
              or p_module = any(coalesce(m.enabled_modules, array[]::text[]))
              or '*' = any(coalesce(m.enabled_modules, array[]::text[]))
            )
          )
        )
    );
$function$;

revoke all on function private.has_district_module_access(uuid,text) from public, anon;
revoke all on function private.has_school_access(uuid,text) from public, anon;
grant execute on function private.has_district_module_access(uuid,text) to authenticated;
grant execute on function private.has_school_access(uuid,text) to authenticated;

-- The original tenant-specific entitlement seed for one district was removed
-- from the shared migration chain. Environments that already applied this
-- migration keep their rows; new districts receive entitlements during
-- onboarding (see docs/security/TENANT_BOOTSTRAP.md).
