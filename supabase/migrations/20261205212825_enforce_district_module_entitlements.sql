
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

insert into public.district_module_entitlements
  (district_id, module_key, is_enabled, entitlement_source, settings)
select d.id, v.module_key, v.is_enabled, 'complimentary', jsonb_build_object('provisioning_note','Initial Weatherford district setup')
from public.districts d
cross join (values
  ('student_management', true),
  ('student_portal', true),
  ('scheduling', true),
  ('course_planning', true),
  ('case_management', true),
  ('inclusion', true),
  ('graduation_tracking', true),
  ('data_entry', true),
  ('reporting', true),
  ('ai_assistants', false)
) as v(module_key, is_enabled)
where d.slug = 'weatherford-isd'
on conflict (district_id, module_key)
do update set
  is_enabled = excluded.is_enabled,
  entitlement_source = excluded.entitlement_source,
  settings = public.district_module_entitlements.settings || excluded.settings,
  updated_at = now();
