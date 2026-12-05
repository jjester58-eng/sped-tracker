-- Let district administrators manage schedule configurations for campuses in their district.
-- Existing school-admin and scheduler permissions remain unchanged.

drop policy if exists school_schedule_configs_member_read on public.school_schedule_configs;
create policy school_schedule_configs_member_read
on public.school_schedule_configs
for select to authenticated
using (
  private.has_school_access(school_id, null)
  or exists (
    select 1 from public.schools s
    where s.id = school_schedule_configs.school_id
      and private.is_district_admin(s.district_id)
  )
);

drop policy if exists school_schedule_configs_admin_insert on public.school_schedule_configs;
create policy school_schedule_configs_admin_insert
on public.school_schedule_configs
for insert to authenticated
with check (
  private.is_school_admin(school_id)
  or private.has_school_access(school_id, 'scheduler')
  or exists (
    select 1 from public.schools s
    where s.id = school_schedule_configs.school_id
      and private.is_district_admin(s.district_id)
  )
);

drop policy if exists school_schedule_configs_admin_update on public.school_schedule_configs;
create policy school_schedule_configs_admin_update
on public.school_schedule_configs
for update to authenticated
using (
  private.is_school_admin(school_id)
  or private.has_school_access(school_id, 'scheduler')
  or exists (
    select 1 from public.schools s
    where s.id = school_schedule_configs.school_id
      and private.is_district_admin(s.district_id)
  )
)
with check (
  private.is_school_admin(school_id)
  or private.has_school_access(school_id, 'scheduler')
  or exists (
    select 1 from public.schools s
    where s.id = school_schedule_configs.school_id
      and private.is_district_admin(s.district_id)
  )
);

drop policy if exists school_schedule_configs_admin_delete on public.school_schedule_configs;
create policy school_schedule_configs_admin_delete
on public.school_schedule_configs
for delete to authenticated
using (
  private.is_school_admin(school_id)
  or private.has_school_access(school_id, 'scheduler')
  or exists (
    select 1 from public.schools s
    where s.id = school_schedule_configs.school_id
      and private.is_district_admin(s.district_id)
  )
);
