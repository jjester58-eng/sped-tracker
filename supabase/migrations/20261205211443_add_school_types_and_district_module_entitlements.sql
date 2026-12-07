
alter table public.schools
  add column if not exists school_type text not null default 'other';

alter table public.schools
  drop constraint if exists schools_school_type_check;

alter table public.schools
  add constraint schools_school_type_check
  check (school_type in (
    'high_school',
    'ninth_grade_center',
    'junior_high',
    'middle_school',
    'intermediate',
    'elementary',
    'alternative',
    'other'
  ));

comment on column public.schools.school_type is
  'Campus classification used for district configuration, grade ranges, and school-specific workflows.';

create table public.district_module_entitlements (
  id uuid primary key default gen_random_uuid(),
  district_id uuid not null references public.districts(id) on delete cascade,
  module_key text not null
    check (module_key in (
      'student_management',
      'student_portal',
      'scheduling',
      'course_planning',
      'case_management',
      'inclusion',
      'graduation_tracking',
      'data_entry',
      'reporting',
      'ai_assistants'
    )),
  is_enabled boolean not null default false,
  entitlement_source text not null default 'manual'
    check (entitlement_source in ('manual','pilot','subscription','complimentary')),
  starts_at timestamptz,
  ends_at timestamptz,
  limits jsonb not null default '{}'::jsonb
    check (jsonb_typeof(limits) = 'object'),
  settings jsonb not null default '{}'::jsonb
    check (jsonb_typeof(settings) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint district_module_entitlements_unique unique (district_id, module_key),
  constraint district_module_entitlements_dates_check
    check (ends_at is null or starts_at is null or ends_at > starts_at)
);

comment on table public.district_module_entitlements is
  'District-level product entitlements, separate from each staff member''s role/module permissions. Billing integrations may manage these later.';
comment on column public.district_module_entitlements.limits is
  'Optional district package limits such as student, campus, or staff caps. No limits are inferred when absent.';

create index district_module_entitlements_district_enabled_idx
  on public.district_module_entitlements (district_id, is_enabled);

alter table public.district_module_entitlements enable row level security;

create policy district_entitlements_read_member
  on public.district_module_entitlements
  for select to authenticated
  using (private.has_district_access(district_id));

create policy district_entitlements_admin_manage
  on public.district_module_entitlements
  for all to authenticated
  using (private.is_platform_admin() or private.is_district_admin(district_id))
  with check (private.is_platform_admin() or private.is_district_admin(district_id));

revoke all on table public.district_module_entitlements from public, anon;
grant select, insert, update, delete on table public.district_module_entitlements to authenticated;
