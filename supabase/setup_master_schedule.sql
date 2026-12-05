-- SPED Tracker shared master schedule + inclusion support
-- Review and apply in the intended Supabase environment before using schedule pages.
-- This script scopes schedule data by school and allows active scheduler memberships.

create table if not exists public.master_schedule_entries (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete restrict,
  class_period_id uuid not null references public.class_periods(id) on delete restrict,
  entry_type text not null default 'teaching'
    check (entry_type in ('teaching','conference','plc','off')),
  course_name text,
  subject text,
  department text,
  room text,
  capacity integer check (capacity is null or capacity between 1 and 60),
  school_year text not null,
  needs_inclusion boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint master_schedule_entry_period_year_key unique (id, class_period_id, school_year),
  constraint master_schedule_entry_school_period_year_key unique (id, school_id, class_period_id, school_year),
  constraint master_schedule_teaching_fields_check check (
    entry_type <> 'teaching' or
    (nullif(trim(course_name), '') is not null and nullif(trim(room), '') is not null)
  )
);

create unique index if not exists master_schedule_teacher_period_year_active_idx
  on public.master_schedule_entries (teacher_id, class_period_id, school_year)
  where is_active;

create index if not exists master_schedule_period_year_idx
  on public.master_schedule_entries (class_period_id, school_year)
  where is_active;

create table if not exists public.inclusion_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  schedule_entry_id uuid not null,
  inclusion_teacher_id uuid not null references public.teachers(id) on delete restrict,
  class_period_id uuid not null,
  school_year text not null,
  created_at timestamptz not null default now(),
  constraint inclusion_assignments_section_period_year_fkey
    foreign key (schedule_entry_id, school_id, class_period_id, school_year)
    references public.master_schedule_entries (id, school_id, class_period_id, school_year)
    on delete cascade,
  constraint inclusion_teacher_period_year_unique
    unique (inclusion_teacher_id, class_period_id, school_year),
  constraint inclusion_section_teacher_unique
    unique (schedule_entry_id, inclusion_teacher_id)
);

create index if not exists inclusion_assignments_year_period_idx
  on public.inclusion_assignments (school_year, class_period_id);

-- Backfill school ownership for databases where these tables already existed.
alter table public.master_schedule_entries
  add column if not exists school_id uuid references public.schools(id) on delete cascade;
update public.master_schedule_entries entry
set school_id = teacher.school_id
from public.teachers teacher
where entry.teacher_id = teacher.id and entry.school_id is null;

alter table public.inclusion_assignments
  add column if not exists school_id uuid references public.schools(id) on delete cascade;
update public.inclusion_assignments assignment
set school_id = entry.school_id
from public.master_schedule_entries entry
where assignment.schedule_entry_id = entry.id and assignment.school_id is null;

do $$
begin
  if exists (
    select 1
    from public.master_schedule_entries entry
    join public.teachers teacher on teacher.id = entry.teacher_id
    join public.class_periods period on period.id = entry.class_period_id
    where entry.school_id is null
       or entry.school_id <> teacher.school_id
       or entry.school_id <> period.school_id
  ) then
    raise exception 'Schedule rows have missing or inconsistent school ownership. Resolve those rows before continuing.';
  end if;

  if exists (
    select 1
    from public.inclusion_assignments assignment
    join public.master_schedule_entries entry on entry.id = assignment.schedule_entry_id
    join public.teachers teacher on teacher.id = assignment.inclusion_teacher_id
    where assignment.school_id is null
       or assignment.school_id <> entry.school_id
       or assignment.school_id <> teacher.school_id
  ) then
    raise exception 'Inclusion assignments have missing or inconsistent school ownership. Resolve those rows before continuing.';
  end if;
end;
$$;

alter table public.master_schedule_entries alter column school_id set not null;
alter table public.inclusion_assignments alter column school_id set not null;

alter table public.inclusion_assignments
  drop constraint if exists inclusion_assignments_section_period_year_fkey;
alter table public.master_schedule_entries
  drop constraint if exists master_schedule_entry_school_period_year_key;
alter table public.master_schedule_entries
  add constraint master_schedule_entry_school_period_year_key
  unique (id, school_id, class_period_id, school_year);
alter table public.inclusion_assignments
  add constraint inclusion_assignments_section_period_year_fkey
  foreign key (schedule_entry_id, school_id, class_period_id, school_year)
  references public.master_schedule_entries (id, school_id, class_period_id, school_year)
  on delete cascade;


create or replace function public.validate_inclusion_assignment()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  classroom_teacher_id uuid;
  support_school_id uuid;
  section_type text;
  section_active boolean;
begin
  select teacher_id, entry_type, is_active
    into classroom_teacher_id, section_type, section_active
  from public.master_schedule_entries
  where id = new.schedule_entry_id
    and school_id = new.school_id
    and class_period_id = new.class_period_id
    and school_year = new.school_year;

  if not found or section_type <> 'teaching' or not section_active then
    raise exception 'Inclusion support can only be assigned to an active teaching section.';
  end if;

  select school_id into support_school_id from public.teachers where id = new.inclusion_teacher_id;
  if support_school_id is distinct from new.school_id then
    raise exception 'Inclusion support staff and teaching section must belong to the same school.';
  end if;

  if classroom_teacher_id = new.inclusion_teacher_id then
    raise exception 'The classroom teacher cannot also be the inclusion teacher for the same section.';
  end if;

  if exists (
    select 1 from public.master_schedule_entries
    where school_id = new.school_id
      and teacher_id = new.inclusion_teacher_id
      and class_period_id = new.class_period_id
      and school_year = new.school_year
      and is_active = true
  ) then
    raise exception 'The inclusion teacher already has a schedule entry during this period. Remove or change that entry before assigning inclusion support.';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_inclusion_assignment_before_write on public.inclusion_assignments;
create trigger validate_inclusion_assignment_before_write
before insert or update on public.inclusion_assignments
for each row execute function public.validate_inclusion_assignment();

create or replace function public.can_manage_school_schedule(target_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or exists (
      select 1
      from public.user_memberships membership
      where membership.user_id = auth.uid()
        and membership.school_id = target_school_id
        and membership.role = 'scheduler'
        and membership.is_active = true
    );
$$;

revoke all on function public.can_manage_school_schedule(uuid) from public, anon;
grant execute on function public.can_manage_school_schedule(uuid) to authenticated;

alter table public.schools enable row level security;
alter table public.teachers enable row level security;
alter table public.class_periods enable row level security;

drop policy if exists "Schedule users read authorized schools" on public.schools;
create policy "Schedule users read authorized schools"
on public.schools for select to authenticated
using ((select public.can_manage_school_schedule(id)));

drop policy if exists "Schedule users read campus teachers" on public.teachers;
create policy "Schedule users read campus teachers"
on public.teachers for select to authenticated
using ((select public.can_manage_school_schedule(school_id)));

drop policy if exists "Schedule users read campus periods" on public.class_periods;
create policy "Schedule users read campus periods"
on public.class_periods for select to authenticated
using ((select public.can_manage_school_schedule(school_id)));

create or replace function public.validate_master_schedule_teacher_period()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.teachers teacher
    join public.class_periods period on period.id = new.class_period_id
    where teacher.id = new.teacher_id
      and teacher.school_id = new.school_id
      and period.school_id = new.school_id
  ) then
    raise exception 'The schedule teacher, period, and school must match.';
  end if;

  if exists (
    select 1 from public.inclusion_assignments
    where school_id = new.school_id
      and inclusion_teacher_id = new.teacher_id
      and class_period_id = new.class_period_id
      and school_year = new.school_year
  ) then
    raise exception 'This teacher is already assigned as inclusion support during this period.';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_master_schedule_teacher_period_before_write on public.master_schedule_entries;
create trigger validate_master_schedule_teacher_period_before_write
before insert or update on public.master_schedule_entries
for each row execute function public.validate_master_schedule_teacher_period();

alter table public.master_schedule_entries enable row level security;
alter table public.inclusion_assignments enable row level security;

drop policy if exists "Admins manage master schedule entries" on public.master_schedule_entries;
create policy "Admins manage master schedule entries"
on public.master_schedule_entries for all to authenticated
using ((select public.can_manage_school_schedule(school_id)))
with check ((select public.can_manage_school_schedule(school_id)));

drop policy if exists "Admins manage inclusion assignments" on public.inclusion_assignments;
create policy "Admins manage inclusion assignments"
on public.inclusion_assignments for all to authenticated
using ((select public.can_manage_school_schedule(school_id)))
with check ((select public.can_manage_school_schedule(school_id)));

grant select, insert, update, delete on public.master_schedule_entries to authenticated;
grant select, insert, update, delete on public.inclusion_assignments to authenticated;


-- Secure AI context access for inclusion-support staff.
-- Student access is derived from a signed-in teacher's active inclusion assignments
-- joined to that student's active schedule row in the same school, section, and year.
drop function if exists public.inclusion_ai_students(uuid, text);
create or replace function public.inclusion_ai_students(
  p_school_year text
)
returns table (student_id uuid, student_name text, grade_level text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct student.id, student.name, student.grade_level
  from public.teachers teacher
  join public.inclusion_assignments assignment
    on assignment.inclusion_teacher_id = teacher.id
   and assignment.school_id = teacher.school_id
   and assignment.school_year = p_school_year
  join public.master_schedule_entries section
    on section.id = assignment.schedule_entry_id
   and section.school_id = assignment.school_id
   and section.school_year = assignment.school_year
   and section.is_active = true
  join public.student_schedule_entries schedule
    on schedule.master_schedule_entry_id = section.id
   and schedule.school_id = section.school_id
   and schedule.school_year = section.school_year
   and schedule.is_active = true
  join public.students student
    on student.id = schedule.student_id
   and student.school_id = schedule.school_id
   and student.is_active = true
  where teacher.user_id = auth.uid()
    and teacher.is_active = true
    and assignment.school_year = p_school_year
  order by student.name
  limit 501;
$;

create or replace function public.get_inclusion_ai_context(
  p_student_id uuid,
  p_school_year text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  authorized_school_id uuid;
  result_context jsonb;
begin
  select student.school_id into authorized_school_id
  from public.teachers teacher
  join public.inclusion_assignments assignment
    on assignment.inclusion_teacher_id = teacher.id
   and assignment.school_id = teacher.school_id
   and assignment.school_year = p_school_year
  join public.master_schedule_entries section
    on section.id = assignment.schedule_entry_id
   and section.school_id = assignment.school_id
   and section.school_year = assignment.school_year
   and section.is_active = true
  join public.student_schedule_entries schedule
    on schedule.master_schedule_entry_id = section.id
   and schedule.school_id = section.school_id
   and schedule.school_year = section.school_year
   and schedule.is_active = true
  join public.students student
    on student.id = schedule.student_id
   and student.school_id = schedule.school_id
   and student.is_active = true
  where teacher.user_id = auth.uid()
    and teacher.is_active = true
    and schedule.student_id = p_student_id
  limit 1;

  if authorized_school_id is null then
    return null;
  end if;

  select jsonb_build_object(
    'schoolYear', p_school_year,
    'studentName', student.name,
    'gradeLevel', student.grade_level,
    'goals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'subject', goal.subject,
        'goal', left(goal.goal_description, 1800)
      ) order by goal.goal_number nulls last, goal.created_at)
      from (
        select g.subject, g.goal_description, g.goal_number, g.created_at
        from public.goals g
        where g.student_id = student.id
          and g.school_id = authorized_school_id
          and g.is_active = true
        order by g.goal_number nulls last, g.created_at
        limit 20
      ) goal
    ), '[]'::jsonb),
    'progress', coalesce((
      select jsonb_agg(jsonb_build_object(
        'reviewDate', progress.review_date,
        'recordedAt', progress.created_at,
        'goalSubject', goal.subject,
        'notes', left(progress.progress_notes, 1400),
        'accommodationsUsed', left(progress.accommodations_used, 500)
      ) order by progress.created_at desc)
      from (
        select wp.review_date, wp.created_at, wp.goal_id, wp.progress_notes, wp.accommodations_used
        from public.weekly_progress wp
        where wp.student_id = student.id
          and wp.school_id = authorized_school_id
        order by wp.created_at desc
        limit 60
      ) progress
      left join public.goals goal
        on goal.id = progress.goal_id
       and goal.school_id = authorized_school_id
    ), '[]'::jsonb)
  )
  into result_context
  from public.students student
  where student.id = p_student_id
    and student.school_id = authorized_school_id
    and student.is_active = true;

  return result_context;
end;
$$;

revoke all on function public.inclusion_ai_students(text) from public, anon;
revoke all on function public.get_inclusion_ai_context(uuid, text) from public, anon;
grant execute on function public.inclusion_ai_students(text) to authenticated;
grant execute on function public.get_inclusion_ai_context(uuid, text) to authenticated;
