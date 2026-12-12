
create extension if not exists pgcrypto;
create schema if not exists private;

create table if not exists public.districts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  district_id uuid not null references public.districts(id) on delete restrict,
  name text not null,
  school_code text,
  timezone text not null default 'America/Chicago',
  is_active boolean not null default true,
  master_schedule_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (district_id, name)
);
create index if not exists schools_district_idx on public.schools(district_id);

create table if not exists public.platform_admin_allowlist (
  email text primary key,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.platform_admin_allowlist enable row level security;

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  active_school_id uuid references public.schools(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  district_id uuid not null references public.districts(id) on delete cascade,
  school_id uuid references public.schools(id) on delete cascade,
  role text not null check (role in ('district_admin','school_admin','case_manager','data_entry','scheduler','inclusion_support','viewer')),
  enabled_modules text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint membership_school_district_check check (school_id is null or district_id is not null)
);
create unique index if not exists user_memberships_school_unique
  on public.user_memberships(user_id, school_id, role) where school_id is not null;
create unique index if not exists user_memberships_district_unique
  on public.user_memberships(user_id, district_id, role) where school_id is null;
create index if not exists user_memberships_user_idx on public.user_memberships(user_id, is_active);

create or replace function private.is_platform_admin()
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.platform_admin_allowlist a
      on lower(a.email) = lower(u.email)
    where u.id = (select auth.uid()) and a.active = true
  );
$$;

create or replace function private.has_school_access(p_school_id uuid, p_module text default null)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select private.is_platform_admin() or exists (
    select 1
    from public.schools s
    join public.user_memberships m
      on m.district_id = s.district_id
     and (m.school_id = s.id or m.school_id is null)
    where s.id = p_school_id
      and m.user_id = (select auth.uid())
      and m.is_active = true
      and (
        m.role in ('district_admin','school_admin')
        or p_module is null
        or p_module = any(m.enabled_modules)
        or '*' = any(m.enabled_modules)
      )
  );
$$;

create or replace function private.is_school_admin(p_school_id uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select private.is_platform_admin() or exists (
    select 1
    from public.schools s
    join public.user_memberships m
      on m.district_id = s.district_id
     and (m.school_id = s.id or m.school_id is null)
    where s.id = p_school_id
      and m.user_id = (select auth.uid())
      and m.is_active = true
      and m.role in ('district_admin','school_admin')
  );
$$;

create or replace function private.is_district_admin(p_district_id uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select private.is_platform_admin() or exists (
    select 1 from public.user_memberships m
    where m.district_id = p_district_id
      and m.school_id is null
      and m.user_id = (select auth.uid())
      and m.is_active = true
      and m.role = 'district_admin'
  );
$$;

create or replace function private.has_district_access(p_district_id uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select private.is_platform_admin() or exists (
    select 1 from public.user_memberships m
    where m.district_id = p_district_id
      and m.user_id = (select auth.uid())
      and m.is_active = true
  );
$$;

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles(user_id, email, display_name)
  values (new.id, coalesce(new.email,''), coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'))
  on conflict (user_id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
after insert or update of email on auth.users
for each row execute function private.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security invoker
set search_path = ''
as $$
  select private.is_platform_admin() or exists (
    select 1 from public.user_memberships m
    where m.user_id = (select auth.uid())
      and m.is_active = true
      and m.role in ('district_admin','school_admin')
  );
$$;

create or replace function public.is_platform_admin()
returns boolean language sql stable security invoker
set search_path = ''
as $$ select private.is_platform_admin(); $$;

grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_platform_admin() to authenticated;

create table if not exists public.case_managers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  email text,
  user_id uuid references auth.users(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (school_id, email)
);

create table if not exists public.teachers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  email text,
  user_id uuid references auth.users(id) on delete set null,
  department text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (school_id, email)
);

create table if not exists public.class_periods (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  start_time time,
  end_time time,
  sort_order integer,
  is_active boolean default true,
  created_at timestamptz not null default now(),
  unique (school_id, name)
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  grade_level text,
  case_manager text,
  case_manager_id uuid references public.case_managers(id) on delete set null,
  status text,
  archived_at timestamptz,
  archived_reason text,
  is_active boolean not null default true,
  graduation_year integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists students_school_active_idx on public.students(school_id, is_active);
create index if not exists students_case_manager_idx on public.students(case_manager_id);

create table if not exists public.data_entry_people (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  email text,
  user_id uuid references auth.users(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (school_id, email)
);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_name text not null,
  data_entry_person_id uuid references public.data_entry_people(id) on delete set null,
  class_period integer,
  class_period_id uuid references public.class_periods(id) on delete set null,
  school_year text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.data_entry_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  data_entry_person_id uuid references public.data_entry_people(id) on delete cascade,
  student_id uuid references public.students(id) on delete cascade,
  case_manager_id uuid references public.case_managers(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint data_entry_assignment_target_check check (class_id is not null or student_id is not null or case_manager_id is not null)
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  goal_description text not null,
  goal_number integer,
  class_id uuid references public.classes(id) on delete set null,
  subject text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists goals_student_idx on public.goals(student_id, is_active);

create table if not exists public.weekly_progress (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  case_manager_id uuid not null references public.case_managers(id) on delete restrict,
  entered_by_id uuid references public.data_entry_people(id) on delete set null,
  entered_by_user_id uuid default auth.uid() references auth.users(id) on delete set null,
  goal_id uuid references public.goals(id) on delete set null,
  class_id uuid references public.classes(id) on delete set null,
  progress_notes text not null,
  accommodations_used text,
  review_date date,
  created_at timestamptz not null default now()
);
create index if not exists weekly_progress_student_date_idx on public.weekly_progress(student_id, review_date desc, created_at desc);

create table if not exists public.master_schedule_entries (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete restrict,
  class_period_id uuid not null references public.class_periods(id) on delete restrict,
  entry_type text not null default 'teaching' check (entry_type in ('teaching','conference','plc','off')),
  course_name text,
  subject text,
  department text,
  room text,
  capacity integer check (capacity is null or capacity between 1 and 60),
  school_year text not null,
  needs_inclusion boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint master_schedule_teaching_fields_check check (
    entry_type <> 'teaching' or
    (nullif(trim(course_name), '') is not null and nullif(trim(room), '') is not null)
  )
);
create unique index if not exists master_schedule_teacher_period_year_active_idx
  on public.master_schedule_entries(teacher_id, class_period_id, school_year) where is_active;
create index if not exists master_schedule_period_year_idx
  on public.master_schedule_entries(school_id, class_period_id, school_year) where is_active;

create table if not exists public.inclusion_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  schedule_entry_id uuid not null references public.master_schedule_entries(id) on delete cascade,
  inclusion_teacher_id uuid not null references public.teachers(id) on delete restrict,
  class_period_id uuid not null references public.class_periods(id) on delete restrict,
  school_year text not null,
  created_at timestamptz not null default now(),
  unique (inclusion_teacher_id, class_period_id, school_year),
  unique (schedule_entry_id, inclusion_teacher_id)
);

create or replace function private.validate_inclusion_assignment()
returns trigger language plpgsql
set search_path = ''
as $$
declare
  lead_teacher uuid;
  kind text;
  active_flag boolean;
begin
  select teacher_id, entry_type, is_active into lead_teacher, kind, active_flag
  from public.master_schedule_entries
  where id = new.schedule_entry_id and school_id = new.school_id
    and class_period_id = new.class_period_id and school_year = new.school_year;
  if not found or kind <> 'teaching' or not active_flag then
    raise exception 'Inclusion support can only be assigned to an active teaching section.';
  end if;
  if lead_teacher = new.inclusion_teacher_id then
    raise exception 'The classroom teacher cannot also be the inclusion teacher.';
  end if;
  if exists (
    select 1 from public.master_schedule_entries e
    where e.school_id = new.school_id and e.teacher_id = new.inclusion_teacher_id
      and e.class_period_id = new.class_period_id and e.school_year = new.school_year
      and e.is_active = true
  ) then
    raise exception 'The inclusion teacher already has a schedule entry during this period.';
  end if;
  return new;
end;
$$;
drop trigger if exists validate_inclusion_assignment_before_write on public.inclusion_assignments;
create trigger validate_inclusion_assignment_before_write
before insert or update on public.inclusion_assignments
for each row execute function private.validate_inclusion_assignment();

create or replace function private.validate_master_schedule_teacher_period()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.inclusion_assignments a
    where a.school_id = new.school_id and a.inclusion_teacher_id = new.teacher_id
      and a.class_period_id = new.class_period_id and a.school_year = new.school_year
  ) then
    raise exception 'This teacher is already assigned as inclusion support during this period.';
  end if;
  return new;
end;
$$;
drop trigger if exists validate_master_schedule_teacher_period_before_write on public.master_schedule_entries;
create trigger validate_master_schedule_teacher_period_before_write
before insert or update on public.master_schedule_entries
for each row execute function private.validate_master_schedule_teacher_period();

create table if not exists public.course_offerings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  school_year text not null,
  course_code text,
  course_name text not null,
  subject text,
  department text,
  grade_levels text[] not null default '{}',
  credit numeric(4,2),
  prerequisites text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.student_schedule_entries (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  master_schedule_entry_id uuid references public.master_schedule_entries(id) on delete set null,
  course_offering_id uuid references public.course_offerings(id) on delete set null,
  class_period_id uuid references public.class_periods(id) on delete restrict,
  teacher_id uuid references public.teachers(id) on delete set null,
  course_name text not null,
  room text,
  school_year text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists student_schedule_student_year_idx on public.student_schedule_entries(student_id, school_year, is_active);

create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  case_manager_id uuid references public.case_managers(id) on delete set null,
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text,
  outlook_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create or replace function private.touch_updated_at()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['schools','user_profiles','students','goals','course_offerings','meetings'] loop
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- Tenant-specific district rows and platform-administrator identities do not
-- belong in the shared migration chain. Environments that already applied this
-- migration keep their existing rows; new environments provision districts and
-- platform administrators per environment (see docs/security/TENANT_BOOTSTRAP.md).

alter table public.districts enable row level security;
alter table public.schools enable row level security;
alter table public.user_profiles enable row level security;
alter table public.user_memberships enable row level security;
alter table public.case_managers enable row level security;
alter table public.teachers enable row level security;
alter table public.class_periods enable row level security;
alter table public.students enable row level security;
alter table public.data_entry_people enable row level security;
alter table public.classes enable row level security;
alter table public.data_entry_assignments enable row level security;
alter table public.goals enable row level security;
alter table public.weekly_progress enable row level security;
alter table public.master_schedule_entries enable row level security;
alter table public.inclusion_assignments enable row level security;
alter table public.course_offerings enable row level security;
alter table public.student_schedule_entries enable row level security;
alter table public.meetings enable row level security;

create policy "districts_read_member" on public.districts for select to authenticated
using (private.has_district_access(id));
create policy "districts_platform_admin_manage" on public.districts for all to authenticated
using (private.is_platform_admin()) with check (private.is_platform_admin());

create policy "schools_read_member" on public.schools for select to authenticated
using (private.has_district_access(district_id));
create policy "schools_admin_insert" on public.schools for insert to authenticated
with check (private.is_district_admin(district_id));
create policy "schools_admin_update" on public.schools for update to authenticated
using (private.is_district_admin(district_id) or private.is_school_admin(id))
with check (private.is_district_admin(district_id) or private.is_school_admin(id));
create policy "schools_platform_admin_delete" on public.schools for delete to authenticated
using (private.is_platform_admin());

create policy "profiles_self_read" on public.user_profiles for select to authenticated
using (user_id = (select auth.uid()) or private.is_platform_admin());
create policy "profiles_self_update" on public.user_profiles for update to authenticated
using (user_id = (select auth.uid()) or private.is_platform_admin())
with check (user_id = (select auth.uid()) or private.is_platform_admin());

create policy "memberships_self_read" on public.user_memberships for select to authenticated
using (user_id = (select auth.uid()) or private.is_platform_admin()
  or (school_id is not null and private.is_school_admin(school_id))
  or (school_id is null and private.is_district_admin(district_id)));
create policy "memberships_admin_manage" on public.user_memberships for all to authenticated
using (private.is_platform_admin() or private.is_district_admin(district_id) or (school_id is not null and private.is_school_admin(school_id)))
with check (private.is_platform_admin() or private.is_district_admin(district_id) or (school_id is not null and private.is_school_admin(school_id)));

create policy "case_managers_read" on public.case_managers for select to authenticated
using (private.has_school_access(school_id,'case_management') or private.has_school_access(school_id,'student_data'));
create policy "case_managers_admin_write" on public.case_managers for all to authenticated
using (private.is_school_admin(school_id) or private.has_school_access(school_id,'case_management'))
with check (private.is_school_admin(school_id) or private.has_school_access(school_id,'case_management'));

create policy "teachers_read" on public.teachers for select to authenticated
using (private.has_school_access(school_id,null));
create policy "teachers_admin_write" on public.teachers for all to authenticated
using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy "periods_read" on public.class_periods for select to authenticated
using (private.has_school_access(school_id,'scheduler') or private.has_school_access(school_id,'inclusion') or private.is_school_admin(school_id));
create policy "periods_admin_write" on public.class_periods for all to authenticated
using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy "students_read_authorized_modules" on public.students for select to authenticated
using (private.has_school_access(school_id,'student_data') or private.has_school_access(school_id,'case_management') or private.has_school_access(school_id,'scheduler') or private.is_school_admin(school_id));
create policy "students_case_management_write" on public.students for all to authenticated
using (private.has_school_access(school_id,'case_management') or private.is_school_admin(school_id))
with check (private.has_school_access(school_id,'case_management') or private.is_school_admin(school_id));

create policy "data_entry_people_read" on public.data_entry_people for select to authenticated
using (private.has_school_access(school_id,'student_data') or private.is_school_admin(school_id));
create policy "data_entry_people_admin_write" on public.data_entry_people for all to authenticated
using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy "classes_read" on public.classes for select to authenticated
using (private.has_school_access(school_id,'student_data') or private.has_school_access(school_id,'case_management') or private.is_school_admin(school_id));
create policy "classes_admin_write" on public.classes for all to authenticated
using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy "data_entry_assignments_read" on public.data_entry_assignments for select to authenticated
using (private.has_school_access(school_id,'student_data') or private.is_school_admin(school_id));
create policy "data_entry_assignments_admin_write" on public.data_entry_assignments for all to authenticated
using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy "goals_read" on public.goals for select to authenticated
using (private.has_school_access(school_id,'case_management') or private.has_school_access(school_id,'student_data') or private.is_school_admin(school_id));
create policy "goals_case_manager_write" on public.goals for all to authenticated
using (private.has_school_access(school_id,'case_management') or private.is_school_admin(school_id))
with check (private.has_school_access(school_id,'case_management') or private.is_school_admin(school_id));

create policy "weekly_progress_read" on public.weekly_progress for select to authenticated
using (private.has_school_access(school_id,'student_data') or private.has_school_access(school_id,'case_management') or private.is_school_admin(school_id));
create policy "weekly_progress_insert_assigned_student" on public.weekly_progress for insert to authenticated
with check (
  private.has_school_access(school_id,'student_data')
  and entered_by_user_id = (select auth.uid())
  and exists (
    select 1 from public.students s
    where s.id = student_id and s.school_id = weekly_progress.school_id
      and s.is_active = true and s.case_manager_id is not null
      and s.case_manager_id = weekly_progress.case_manager_id
  )
);
create policy "weekly_progress_update_own_or_admin" on public.weekly_progress for update to authenticated
using (entered_by_user_id = (select auth.uid()) or private.has_school_access(school_id,'case_management') or private.is_school_admin(school_id))
with check (entered_by_user_id = (select auth.uid()) or private.has_school_access(school_id,'case_management') or private.is_school_admin(school_id));
create policy "weekly_progress_delete_admin" on public.weekly_progress for delete to authenticated
using (private.is_school_admin(school_id));

create policy "master_schedule_read_when_published" on public.master_schedule_entries for select to authenticated
using (
  private.has_school_access(school_id,'scheduler')
  and (private.is_school_admin(school_id) or exists (
    select 1 from public.schools s where s.id = master_schedule_entries.school_id and s.master_schedule_published = true
  ))
);
create policy "master_schedule_admin_write" on public.master_schedule_entries for all to authenticated
using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy "inclusion_read_when_published" on public.inclusion_assignments for select to authenticated
using (
  (private.has_school_access(school_id,'inclusion') or private.has_school_access(school_id,'scheduler'))
  and (private.is_school_admin(school_id) or exists (
    select 1 from public.schools s where s.id = inclusion_assignments.school_id and s.master_schedule_published = true
  ))
);
create policy "inclusion_admin_write" on public.inclusion_assignments for all to authenticated
using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy "course_offerings_read" on public.course_offerings for select to authenticated
using (private.has_school_access(school_id,'scheduler') or private.is_school_admin(school_id));
create policy "course_offerings_admin_write" on public.course_offerings for all to authenticated
using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy "student_schedule_read_when_published" on public.student_schedule_entries for select to authenticated
using (
  private.has_school_access(school_id,'scheduler')
  and (private.is_school_admin(school_id) or exists (
    select 1 from public.schools s where s.id = student_schedule_entries.school_id and s.master_schedule_published = true
  ))
);
create policy "student_schedule_admin_write" on public.student_schedule_entries for all to authenticated
using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy "meetings_owner_or_case_manager_read" on public.meetings for select to authenticated
using (owner_user_id = (select auth.uid()) or private.has_school_access(school_id,'case_management') or private.is_school_admin(school_id));
create policy "meetings_owner_insert" on public.meetings for insert to authenticated
with check (owner_user_id = (select auth.uid()) and private.has_school_access(school_id,'case_management'));
create policy "meetings_owner_update" on public.meetings for update to authenticated
using (owner_user_id = (select auth.uid()) or private.is_school_admin(school_id))
with check (owner_user_id = (select auth.uid()) or private.is_school_admin(school_id));
create policy "meetings_owner_delete" on public.meetings for delete to authenticated
using (owner_user_id = (select auth.uid()) or private.is_school_admin(school_id));

grant select, insert, update, delete on public.districts, public.schools, public.user_profiles, public.user_memberships,
  public.case_managers, public.teachers, public.class_periods, public.students, public.data_entry_people,
  public.classes, public.data_entry_assignments, public.goals, public.weekly_progress,
  public.master_schedule_entries, public.inclusion_assignments, public.course_offerings,
  public.student_schedule_entries, public.meetings to authenticated;
