
alter table public.students
  add column if not exists local_student_id text;

create unique index if not exists students_school_local_id_uidx
  on public.students (school_id, local_student_id)
  where local_student_id is not null and btrim(local_student_id) <> '';

create table if not exists public.student_enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  school_year text not null,
  grade_level text not null,
  enrollment_status text not null default 'active'
    check (enrollment_status in ('active','withdrawn','transferred','graduated','archived')),
  entry_date date,
  exit_date date,
  exit_reason text,
  reentry_of uuid references public.student_enrollments(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (exit_date is null or entry_date is null or exit_date >= entry_date)
);

create index if not exists student_enrollments_student_year_idx
  on public.student_enrollments(student_id, school_year desc);
create index if not exists student_enrollments_school_status_idx
  on public.student_enrollments(school_id, enrollment_status, school_year);

create table if not exists public.student_course_history (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  school_year text not null,
  course_code text,
  course_name text not null,
  subject text,
  semester text,
  final_grade numeric(5,2),
  credits_attempted numeric(5,2) not null default 0,
  credits_earned numeric(5,2) not null default 0,
  completion_status text not null default 'in_progress'
    check (completion_status in ('in_progress','passed','failed','withdrawn','credit_recovery','transferred')),
  repeated_course boolean not null default false,
  repeat_of uuid references public.student_course_history(id) on delete set null,
  source_system text,
  source_record_id text,
  imported_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (credits_attempted >= 0 and credits_earned >= 0 and credits_earned <= credits_attempted)
);

create index if not exists student_course_history_student_year_idx
  on public.student_course_history(student_id, school_year desc);
create index if not exists student_course_history_course_code_idx
  on public.student_course_history(school_id, course_code);

create table if not exists public.graduation_plans (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  plan_code text not null,
  plan_name text not null,
  description text,
  graduation_year_start integer,
  graduation_year_end integer,
  total_credits_required numeric(5,2),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, plan_code)
);

create table if not exists public.graduation_requirements (
  id uuid primary key default gen_random_uuid(),
  graduation_plan_id uuid not null references public.graduation_plans(id) on delete cascade,
  subject_area text not null,
  requirement_name text not null,
  course_code text,
  required_credits numeric(5,2) not null default 0,
  required_course_count integer not null default 0,
  minimum_grade numeric(5,2),
  is_required boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check (required_credits >= 0 and required_course_count >= 0)
);

create index if not exists graduation_requirements_plan_idx
  on public.graduation_requirements(graduation_plan_id, sort_order);

create table if not exists public.student_graduation_progress (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  graduation_plan_id uuid references public.graduation_plans(id) on delete set null,
  school_year text not null,
  credits_earned numeric(6,2) not null default 0,
  credits_required numeric(6,2),
  requirements_met boolean not null default false,
  progress_details jsonb not null default '{}'::jsonb,
  review_status text not null default 'not_reviewed'
    check (review_status in ('not_reviewed','on_track','at_risk','eligible_for_graduation','approved_to_graduate')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  notes text,
  calculated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists student_graduation_progress_student_year_idx
  on public.student_graduation_progress(student_id, school_year desc);

create table if not exists public.grade_promotion_reviews (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  school_year text not null,
  from_grade text not null,
  recommended_grade text,
  decision text not null default 'pending'
    check (decision in ('pending','promoted','retained','conditional','graduation_review','graduated')),
  credits_earned numeric(6,2),
  credits_required numeric(6,2),
  recommendation_reason text,
  decision_notes text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists grade_promotion_reviews_student_year_idx
  on public.grade_promotion_reviews(student_id, school_year desc);

create table if not exists public.student_status_history (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  event_type text not null check (event_type in ('status_changed','grade_changed','student_reactivated')),
  previous_status text,
  new_status text,
  previous_grade text,
  new_grade text,
  reason text,
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists student_status_history_student_idx
  on public.student_status_history(student_id, created_at desc);

alter table public.student_enrollments enable row level security;
alter table public.student_course_history enable row level security;
alter table public.graduation_plans enable row level security;
alter table public.graduation_requirements enable row level security;
alter table public.student_graduation_progress enable row level security;
alter table public.grade_promotion_reviews enable row level security;
alter table public.student_status_history enable row level security;

grant select, insert, update on public.student_enrollments to authenticated;
grant select, insert, update on public.student_course_history to authenticated;
grant select, insert, update on public.graduation_plans to authenticated;
grant select, insert, update, delete on public.graduation_requirements to authenticated;
grant select, insert, update on public.student_graduation_progress to authenticated;
grant select, insert, update on public.grade_promotion_reviews to authenticated;
grant select on public.student_status_history to authenticated;

drop policy if exists student_enrollments_read_scoped on public.student_enrollments;
create policy student_enrollments_read_scoped on public.student_enrollments
  for select to authenticated using (private.can_access_student(student_id));
drop policy if exists student_enrollments_admin_write on public.student_enrollments;
create policy student_enrollments_admin_write on public.student_enrollments
  for all to authenticated using (private.is_school_admin(school_id))
  with check (private.is_school_admin(school_id));

drop policy if exists student_course_history_read_scoped on public.student_course_history;
create policy student_course_history_read_scoped on public.student_course_history
  for select to authenticated using (private.can_access_student(student_id));
drop policy if exists student_course_history_admin_write on public.student_course_history;
create policy student_course_history_admin_write on public.student_course_history
  for all to authenticated using (private.is_school_admin(school_id))
  with check (private.is_school_admin(school_id));

drop policy if exists graduation_plans_read_scoped on public.graduation_plans;
create policy graduation_plans_read_scoped on public.graduation_plans
  for select to authenticated using (
    private.is_school_admin(school_id) or private.has_school_access(school_id, 'course_planning')
  );
drop policy if exists graduation_plans_admin_write on public.graduation_plans;
create policy graduation_plans_admin_write on public.graduation_plans
  for all to authenticated using (private.is_school_admin(school_id))
  with check (private.is_school_admin(school_id));

drop policy if exists graduation_requirements_read_scoped on public.graduation_requirements;
create policy graduation_requirements_read_scoped on public.graduation_requirements
  for select to authenticated using (
    exists (
      select 1 from public.graduation_plans gp
      where gp.id = graduation_plan_id
        and (private.is_school_admin(gp.school_id) or private.has_school_access(gp.school_id, 'course_planning'))
    )
  );
drop policy if exists graduation_requirements_admin_write on public.graduation_requirements;
create policy graduation_requirements_admin_write on public.graduation_requirements
  for all to authenticated using (
    exists (select 1 from public.graduation_plans gp where gp.id = graduation_plan_id and private.is_school_admin(gp.school_id))
  )
  with check (
    exists (select 1 from public.graduation_plans gp where gp.id = graduation_plan_id and private.is_school_admin(gp.school_id))
  );

drop policy if exists student_graduation_progress_read_scoped on public.student_graduation_progress;
create policy student_graduation_progress_read_scoped on public.student_graduation_progress
  for select to authenticated using (private.can_access_student(student_id));
drop policy if exists student_graduation_progress_admin_write on public.student_graduation_progress;
create policy student_graduation_progress_admin_write on public.student_graduation_progress
  for all to authenticated using (private.is_school_admin(school_id))
  with check (private.is_school_admin(school_id));

drop policy if exists grade_promotion_reviews_read_scoped on public.grade_promotion_reviews;
create policy grade_promotion_reviews_read_scoped on public.grade_promotion_reviews
  for select to authenticated using (private.can_access_student(student_id));
drop policy if exists grade_promotion_reviews_admin_write on public.grade_promotion_reviews;
create policy grade_promotion_reviews_admin_write on public.grade_promotion_reviews
  for all to authenticated using (private.is_school_admin(school_id))
  with check (private.is_school_admin(school_id));

drop policy if exists student_status_history_read_scoped on public.student_status_history;
create policy student_status_history_read_scoped on public.student_status_history
  for select to authenticated using (private.can_access_student(student_id));

create or replace function private.log_student_lifecycle_change()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_event text;
begin
  if auth.uid() is null then
    return new;
  end if;

  if old.status is distinct from new.status or old.is_active is distinct from new.is_active then
    v_event := case
      when coalesce(old.is_active, true) = false and coalesce(new.is_active, true) = true
        then 'student_reactivated'
      else 'status_changed'
    end;
    insert into public.student_status_history (
      school_id, student_id, event_type, previous_status, new_status, reason, changed_by
    ) values (
      new.school_id, new.id, v_event, old.status, new.status, new.archived_reason, auth.uid()
    );
  end if;

  if old.grade_level is distinct from new.grade_level then
    insert into public.student_status_history (
      school_id, student_id, event_type, previous_grade, new_grade, changed_by
    ) values (
      new.school_id, new.id, 'grade_changed', old.grade_level, new.grade_level, auth.uid()
    );
  end if;
  return new;
end;
$$;

revoke all on function private.log_student_lifecycle_change() from public, anon, authenticated;

drop trigger if exists students_lifecycle_audit on public.students;
create trigger students_lifecycle_audit
  after update of status, is_active, grade_level on public.students
  for each row execute function private.log_student_lifecycle_change();
