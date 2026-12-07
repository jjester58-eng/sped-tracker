
drop policy if exists school_schedule_configs_staff_manage on public.school_schedule_configs;

create policy school_schedule_configs_admin_insert
on public.school_schedule_configs
for insert to authenticated
with check (
  private.is_school_admin(school_id)
  or private.has_school_access(school_id, 'scheduler')
);

create policy school_schedule_configs_admin_update
on public.school_schedule_configs
for update to authenticated
using (
  private.is_school_admin(school_id)
  or private.has_school_access(school_id, 'scheduler')
)
with check (
  private.is_school_admin(school_id)
  or private.has_school_access(school_id, 'scheduler')
);

create policy school_schedule_configs_admin_delete
on public.school_schedule_configs
for delete to authenticated
using (
  private.is_school_admin(school_id)
  or private.has_school_access(school_id, 'scheduler')
);

drop policy if exists district_entitlements_admin_manage on public.district_module_entitlements;

create policy district_entitlements_admin_insert
on public.district_module_entitlements
for insert to authenticated
with check (
  private.is_platform_admin()
  or private.is_district_admin(district_id)
);

create policy district_entitlements_admin_update
on public.district_module_entitlements
for update to authenticated
using (
  private.is_platform_admin()
  or private.is_district_admin(district_id)
)
with check (
  private.is_platform_admin()
  or private.is_district_admin(district_id)
);

create policy district_entitlements_admin_delete
on public.district_module_entitlements
for delete to authenticated
using (
  private.is_platform_admin()
  or private.is_district_admin(district_id)
);
