-- ElevatEd initial secure schema for SPED Tracker
-- Creates the app schema, role model, Google-domain guard, RLS, and published schedule gate.
-- No student records are seeded or imported.

create extension if not exists pgcrypto;

create table public.admin_email_allowlist (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
insert into public.admin_email_allowlist(email) values
  ('jjester@weatherfordisd.com'),
  ('jkarcher@weatherfordisd.com')
on conflict (email) do nothing;

create table public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'staff' check (role in ('admin','case_manager','staff')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.admin_users (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  email text not null,
  name text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz default now()
);

create table public.case_managers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

create table public.class_periods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_time time,
  end_time time,
  sort_order integer,
  is_active boolean default true,
  created_at timestamptz default now()
);

create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  name text,
  email text,
  user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

create table public.data_entry_people (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  user_id uuid unique references auth.users(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz default now()
);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  class_name text not null,
  data_entry_person_id uuid not null references public.data_entry_people(id) on delete restrict,
  class_period integer,
  class_period_id uuid references public.class_periods(id) on delete set null,
  school_year text,
  is_active boolean not null default true,
  created_at timestamptz default now()
);

create table public.data_entry_assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  data_entry_person_id uuid not null references public.data_entry_people(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz default now(),
  unique(class_id, data_entry_person_id)
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  grade_level text,
  case_manager text,
  case_manager_id uuid references public.case_managers(id) on delete set null,
  status text,
  archived_at timestamptz,
  archived_reason text,
  is_active boolean not null default true,
  graduation_year integer,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index students_case_manager_id_idx on public.students(case_manager_id);
create index students_active_name_idx on public.students(name) where is_active;

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  goal_description text not null,
  goal_number integer,
  class_id uuid references public.classes(id) on delete set null,
  subject text,
  is_active boolean not null default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index goals_student_id_idx on public.goals(student_id);

create table public.weekly_progress (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  goal_id uuid references public.goals(id) on delete set null,
  case_manager_id uuid references public.case_managers(id) on delete set null,
  entered_by_id uuid references public.data_entry_people(id) on delete set null,
  teacher_id uuid references public.teachers(id) on delete set null,
  class_id uuid references public.classes(id) on delete set null,
  class_period text,
  school_year text,
  week_of date not null,
  notes text,
  progress_notes text,
  accommodations_used text,
  review_date date,
  created_by_user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index weekly_progress_student_date_idx on public.weekly_progress(student_id, week_of desc);

create table public.master_schedule_entries (
  id uuid primary key default gen_random_uuid(),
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
    entry_type <> 'teaching' or (nullif(trim(course_name),'') is not null and nullif(trim(room),'') is not null)
  )
);
create unique index master_schedule_teacher_period_year_active_idx
  on public.master_schedule_entries(teacher_id,class_period_id,school_year) where is_active;
create index master_schedule_period_year_idx
  on public.master_schedule_entries(class_period_id,school_year) where is_active;

create table public.inclusion_assignments (
  id uuid primary key default gen_random_uuid(),
  schedule_entry_id uuid not null references public.master_schedule_entries(id) on delete cascade,
  inclusion_teacher_id uuid not null references public.teachers(id) on delete restrict,
  class_period_id uuid not null references public.class_periods(id) on delete restrict,
  school_year text not null,
  created_at timestamptz not null default now(),
  unique(inclusion_teacher_id,class_period_id,school_year),
  unique(schedule_entry_id,inclusion_teacher_id)
);

create table public.schedule_publications (
  school_year text primary key,
  is_published boolean not null default false,
  published_at timestamptz,
  published_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Domain restriction and automatic first-admin assignment. Google OAuth must still be enabled in Auth settings.
create or replace function public.guard_weatherford_email()
returns trigger language plpgsql security definer set search_path = public, auth
as $$
begin
  if new.email is null or lower(new.email) !~ '^[^@]+@weatherfordisd[.]com$' then
    raise exception 'Only verified @weatherfordisd.com accounts may use SPED Tracker.';
  end if;
  return new;
end;
$$;

create or replace function public.provision_sped_tracker_user()
returns trigger language plpgsql security definer set search_path = public, auth
as $$
declare assigned_role text;
begin
  select case when exists (
    select 1 from public.admin_email_allowlist a where a.email = lower(new.email)
  ) then 'admin' else 'staff' end into assigned_role;

  insert into public.user_roles(user_id,email,role,is_active)
  values(new.id,lower(new.email),assigned_role,true)
  on conflict(user_id) do update set email=excluded.email, role=excluded.role, is_active=true, updated_at=now();

  if assigned_role = 'admin' then
    insert into public.admins(user_id,email) values(new.id,lower(new.email))
    on conflict(user_id) do update set email=excluded.email;
    insert into public.admin_users(user_id,email,name,active) values(new.id,lower(new.email),coalesce(new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'name'),true)
    on conflict(user_id) do update set email=excluded.email, active=true;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_weatherford_email_before_auth_user on auth.users;
create trigger guard_weatherford_email_before_auth_user
before insert or update of email on auth.users
for each row execute function public.guard_weatherford_email();

drop trigger if exists provision_sped_tracker_user_after_auth_user on auth.users;
create trigger provision_sped_tracker_user_after_auth_user
after insert on auth.users
for each row execute function public.provision_sped_tracker_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, auth
as $$
  select exists(select 1 from public.user_roles r where r.user_id=auth.uid() and r.role='admin' and r.is_active);
$$;

create or replace function public.is_case_manager()
returns boolean language sql stable security definer set search_path = public, auth
as $$
  select exists(select 1 from public.user_roles r where r.user_id=auth.uid() and r.role='case_manager' and r.is_active);
$$;

create or replace function public.is_district_user()
returns boolean language sql stable security definer set search_path = public, auth
as $$
  select exists(select 1 from public.user_roles r where r.user_id=auth.uid() and r.is_active)
    and coalesce((auth.jwt()->>'email') ilike '%@weatherfordisd.com',false);
$$;

create or replace function public.owns_case_manager_record(p_case_manager_id uuid)
returns boolean language sql stable security definer set search_path = public, auth
as $$
  select exists(select 1 from public.case_managers cm where cm.id=p_case_manager_id and cm.user_id=auth.uid());
$$;

create or replace function public.can_access_student(p_student_id uuid)
returns boolean language sql stable security definer set search_path = public, auth
as $$
  select public.is_admin() or exists(
    select 1 from public.students s join public.case_managers cm on cm.id=s.case_manager_id
    where s.id=p_student_id and cm.user_id=auth.uid()
  );
$$;

create or replace function public.get_data_entry_student_roster()
returns table(id uuid,name text,grade_level text,case_manager text,case_manager_id uuid)
language sql stable security definer set search_path = public, auth
as $$
  select s.id,s.name,s.grade_level,s.case_manager,s.case_manager_id
  from public.students s
  where public.is_district_user() and s.is_active and s.case_manager_id is not null
  order by s.name;
$$;

revoke all on function public.get_data_entry_student_roster() from public, anon;
grant execute on function public.get_data_entry_student_roster() to authenticated;

-- Optional legacy text-to-FK bridge when an Admin loads/updates a student.
create or replace function public.sync_student_case_manager_id()
returns trigger language plpgsql set search_path = public
as $$
begin
  if new.case_manager_id is null and nullif(trim(new.case_manager),'') is not null then
    select id into new.case_manager_id from public.case_managers
    where lower(name)=lower(trim(new.case_manager)) limit 1;
  end if;
  if new.case_manager_id is not null then
    select name into new.case_manager from public.case_managers where id=new.case_manager_id;
  end if;
  return new;
end;
$$;
create trigger sync_student_case_manager_before_write
before insert or update of case_manager,case_manager_id on public.students
for each row execute function public.sync_student_case_manager_id();

-- Enable RLS on every application table.
alter table public.admin_email_allowlist enable row level security;
alter table public.user_roles enable row level security;
alter table public.admin_users enable row level security;
alter table public.admins enable row level security;
alter table public.case_managers enable row level security;
alter table public.class_periods enable row level security;
alter table public.teachers enable row level security;
alter table public.data_entry_people enable row level security;
alter table public.classes enable row level security;
alter table public.data_entry_assignments enable row level security;
alter table public.students enable row level security;
alter table public.goals enable row level security;
alter table public.weekly_progress enable row level security;
alter table public.master_schedule_entries enable row level security;
alter table public.inclusion_assignments enable row level security;
alter table public.schedule_publications enable row level security;

-- Remove default broad grants, then grant only the API operations required by the app.
revoke all on all tables in schema public from anon, authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;
grant usage,select on all sequences in schema public to authenticated;

create policy "users read own role or admins read all" on public.user_roles
for select to authenticated using (user_id=auth.uid() or public.is_admin());
create policy "admins manage roles" on public.user_roles
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "admins manage admin allowlist" on public.admin_email_allowlist
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage admin_users" on public.admin_users
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage admins" on public.admins
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "case managers read own record or admins read all" on public.case_managers
for select to authenticated using (user_id=auth.uid() or public.is_admin());
create policy "admins manage case managers" on public.case_managers
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "admins manage students" on public.students
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "case managers read assigned students" on public.students
for select to authenticated using (public.owns_case_manager_record(case_manager_id));

create policy "staff and case managers read active goals for assigned roster" on public.goals
for select to authenticated using (
  public.is_admin()
  or public.can_access_student(student_id)
  or (public.is_district_user() and exists(
    select 1 from public.students s where s.id=goals.student_id and s.is_active and s.case_manager_id is not null
  ))
);
create policy "admins manage goals" on public.goals
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "progress readable by admin, assigned case manager, or author" on public.weekly_progress
for select to authenticated using (
  public.is_admin()
  or public.can_access_student(student_id)
  or created_by_user_id=auth.uid()
);
create policy "district staff enter progress for case-managed active students" on public.weekly_progress
for insert to authenticated with check (
  public.is_district_user()
  and created_by_user_id=auth.uid()
  and exists(select 1 from public.students s where s.id=student_id and s.is_active and s.case_manager_id is not null)
  and (goal_id is null or exists(select 1 from public.goals g where g.id=goal_id and g.student_id=student_id and g.is_active))
);
create policy "admins update progress" on public.weekly_progress
for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins delete progress" on public.weekly_progress
for delete to authenticated using (public.is_admin());

create policy "admins manage teachers" on public.teachers
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "published schedule teachers visible" on public.teachers
for select to authenticated using (
  exists(select 1 from public.master_schedule_entries e join public.schedule_publications p on p.school_year=e.school_year
    where e.teacher_id=teachers.id and e.is_active and p.is_published)
  or user_id=auth.uid()
);

create policy "admins manage periods" on public.class_periods
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "published schedule periods visible" on public.class_periods
for select to authenticated using (
  exists(select 1 from public.master_schedule_entries e join public.schedule_publications p on p.school_year=e.school_year
    where e.class_period_id=class_periods.id and e.is_active and p.is_published)
);

create policy "admins manage schedule entries" on public.master_schedule_entries
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "district users read published schedule entries" on public.master_schedule_entries
for select to authenticated using (
  public.is_district_user() and is_active and exists(
    select 1 from public.schedule_publications p where p.school_year=master_schedule_entries.school_year and p.is_published
  )
);

create policy "admins manage inclusion assignments" on public.inclusion_assignments
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "district users read published inclusion assignments" on public.inclusion_assignments
for select to authenticated using (
  public.is_district_user() and exists(
    select 1 from public.schedule_publications p where p.school_year=inclusion_assignments.school_year and p.is_published
  )
);

create policy "admins manage schedule publication" on public.schedule_publications
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "district users see published years only" on public.schedule_publications
for select to authenticated using (public.is_district_user() and is_published);

create policy "admins manage data entry people" on public.data_entry_people
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "users read own data entry profile" on public.data_entry_people
for select to authenticated using (user_id=auth.uid() or lower(email)=lower(auth.jwt()->>'email'));

create policy "admins manage classes" on public.classes
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "assigned staff read classes" on public.classes
for select to authenticated using (
  exists(select 1 from public.data_entry_people p where p.id=classes.data_entry_person_id
    and (p.user_id=auth.uid() or lower(p.email)=lower(auth.jwt()->>'email')))
  or exists(select 1 from public.data_entry_assignments a join public.data_entry_people p on p.id=a.data_entry_person_id
    where a.class_id=classes.id and a.is_active and (p.user_id=auth.uid() or lower(p.email)=lower(auth.jwt()->>'email')))
);

create policy "admins manage data entry assignments" on public.data_entry_assignments
for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "users read own class assignments" on public.data_entry_assignments
for select to authenticated using (
  exists(select 1 from public.data_entry_people p where p.id=data_entry_assignments.data_entry_person_id
    and (p.user_id=auth.uid() or lower(p.email)=lower(auth.jwt()->>'email')))
);

-- Security-definer helpers are callable only by signed-in district users through the app.
revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_case_manager() from public, anon;
revoke all on function public.is_district_user() from public, anon;
revoke all on function public.owns_case_manager_record(uuid) from public, anon;
revoke all on function public.can_access_student(uuid) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_case_manager() to authenticated;
grant execute on function public.is_district_user() to authenticated;
grant execute on function public.owns_case_manager_record(uuid) to authenticated;
grant execute on function public.can_access_student(uuid) to authenticated;

-- Ensure future tables do not silently inherit broad access.
alter default privileges in schema public revoke all on tables from anon, authenticated;
