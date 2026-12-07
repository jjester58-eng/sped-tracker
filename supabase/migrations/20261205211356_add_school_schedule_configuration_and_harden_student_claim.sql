
create table public.school_schedule_configs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  school_year text not null,
  schedule_model text not null
    check (schedule_model in ('block', 'traditional', 'hybrid', 'custom')),
  cycle_days smallint not null default 1
    check (cycle_days between 1 and 14),
  periods_per_day smallint not null
    check (periods_per_day between 1 and 16),
  periods_per_cycle smallint not null
    check (periods_per_cycle between 1 and 32),
  max_student_courses_per_cycle smallint
    check (max_student_courses_per_cycle is null
      or max_student_courses_per_cycle between 1 and periods_per_cycle),
  rotation_labels text[] not null default array['Daily']::text[],
  is_active boolean not null default true,
  settings jsonb not null default '{}'::jsonb
    check (jsonb_typeof(settings) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint school_schedule_configs_school_year_key unique (school_id, school_year),
  constraint school_schedule_configs_rotation_length_check
    check (cardinality(rotation_labels) = cycle_days),
  constraint school_schedule_configs_rotation_labels_check
    check (array_position(rotation_labels, '') is null),
  constraint school_schedule_configs_traditional_cycle_check
    check (schedule_model <> 'traditional' or cycle_days = 1)
);

comment on table public.school_schedule_configs is
  'School-year-specific schedule model configuration. Each campus can use its own calendar and period structure.';
comment on column public.school_schedule_configs.periods_per_day is
  'Number of instructional periods or blocks occurring on one instructional day.';
comment on column public.school_schedule_configs.periods_per_cycle is
  'Total distinct course slots in the full rotation cycle (for example, 8 in a 6-of-8 A/B model).';
comment on column public.school_schedule_configs.max_student_courses_per_cycle is
  'Maximum distinct courses a student may carry during the rotation cycle; null means no configured cap.';
comment on column public.school_schedule_configs.rotation_labels is
  'Ordered day labels for the cycle, such as {A,B} or {Daily}.';

create index school_schedule_configs_school_active_idx
  on public.school_schedule_configs (school_id, is_active);

alter table public.school_schedule_configs enable row level security;

create policy school_schedule_configs_staff_manage
  on public.school_schedule_configs
  for all
  to authenticated
  using (
    private.is_school_admin(school_id)
    or private.has_school_access(school_id, 'scheduler')
  )
  with check (
    private.is_school_admin(school_id)
    or private.has_school_access(school_id, 'scheduler')
  );

revoke all on table public.school_schedule_configs from public, anon;
grant select, insert, update, delete on table public.school_schedule_configs to authenticated;

create or replace function private.claim_student_account_impl()
returns table(student_id uuid, school_id uuid, student_name text)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_jwt_email text := lower(btrim(coalesce(auth.jwt()->>'email', '')));
  v_email_confirmed_at timestamptz;
  v_match_count integer;
  v_student public.students%rowtype;
begin
  if v_user_id is null then
    raise exception 'A signed-in account is required';
  end if;

  select lower(btrim(u.email)), u.email_confirmed_at
    into v_email, v_email_confirmed_at
  from auth.users u
  where u.id = v_user_id;

  if not found or v_email is null or v_email = ''
     or v_email_confirmed_at is null
     or v_jwt_email <> v_email then
    raise exception 'A verified Auth email matching the current sign-in is required';
  end if;

  select count(*)::integer
    into v_match_count
  from public.students s
  where lower(btrim(s.student_email)) = v_email
    and s.is_active = true
    and coalesce(s.status, 'active') not in ('inactive', 'deactivated', 'graduated', 'archived');

  if v_match_count <> 1 then
    raise exception 'Exactly one active student record must match this verified email. Contact your school office.';
  end if;

  select s.*
    into v_student
  from public.students s
  where lower(btrim(s.student_email)) = v_email
    and s.is_active = true
    and coalesce(s.status, 'active') not in ('inactive', 'deactivated', 'graduated', 'archived')
  for update;

  if v_student.auth_user_id is not null and v_student.auth_user_id <> v_user_id then
    raise exception 'This student record is already linked to another account. Contact your school office.';
  end if;

  update public.students
     set auth_user_id = v_user_id,
         updated_at = now()
   where id = v_student.id
     and (auth_user_id is null or auth_user_id = v_user_id);

  if not found then
    raise exception 'The student account could not be linked safely. Contact your school office.';
  end if;

  return query
    select v_student.id, v_student.school_id, v_student.name;
end;
$function$;
