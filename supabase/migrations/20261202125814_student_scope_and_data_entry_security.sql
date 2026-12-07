
create or replace function private.is_student_case_manager(p_student_id uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    join public.case_managers cm on cm.id = s.case_manager_id and cm.school_id = s.school_id
    where s.id = p_student_id
      and cm.user_id = (select auth.uid())
      and cm.is_active = true
      and s.is_active = true
  );
$$;

create or replace function private.is_assigned_data_entry(p_student_id uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    join public.data_entry_assignments a
      on a.school_id = s.school_id and a.is_active = true
     and (a.student_id = s.id or a.case_manager_id = s.case_manager_id)
    join public.data_entry_people d
      on d.id = a.data_entry_person_id and d.school_id = s.school_id
     and d.user_id = (select auth.uid()) and d.is_active = true
    where s.id = p_student_id and s.is_active = true
  );
$$;

create or replace function private.can_access_student(p_student_id uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select private.is_platform_admin()
    or exists (
      select 1 from public.students s
      where s.id = p_student_id
        and (private.is_school_admin(s.school_id)
          or private.is_student_case_manager(s.id)
          or private.is_assigned_data_entry(s.id)
          or private.has_school_access(s.school_id,'scheduler'))
    );
$$;

grant execute on function private.is_student_case_manager(uuid) to authenticated;
grant execute on function private.is_assigned_data_entry(uuid) to authenticated;
grant execute on function private.can_access_student(uuid) to authenticated;

drop policy if exists students_read_authorized_modules on public.students;
drop policy if exists students_case_management_write on public.students;
create policy students_read_scoped on public.students for select to authenticated
using (private.can_access_student(id));
create policy students_case_manager_insert on public.students for insert to authenticated
with check (private.is_school_admin(school_id) or private.has_school_access(school_id,'case_management'));
create policy students_case_manager_update on public.students for update to authenticated
using (private.is_school_admin(school_id) or private.is_student_case_manager(id))
with check (private.is_school_admin(school_id) or private.is_student_case_manager(id));
create policy students_admin_delete on public.students for delete to authenticated
using (private.is_school_admin(school_id));

drop policy if exists goals_read on public.goals;
drop policy if exists goals_case_manager_write on public.goals;
create policy goals_read_scoped on public.goals for select to authenticated
using (private.can_access_student(student_id));
create policy goals_case_manager_insert on public.goals for insert to authenticated
with check (private.is_school_admin(school_id) or private.is_student_case_manager(student_id));
create policy goals_case_manager_update on public.goals for update to authenticated
using (private.is_school_admin(school_id) or private.is_student_case_manager(student_id))
with check (private.is_school_admin(school_id) or private.is_student_case_manager(student_id));
create policy goals_admin_delete on public.goals for delete to authenticated
using (private.is_school_admin(school_id));

drop policy if exists weekly_progress_read on public.weekly_progress;
create policy weekly_progress_read_scoped on public.weekly_progress for select to authenticated
using (private.can_access_student(student_id));

drop policy if exists weekly_progress_insert_assigned_student on public.weekly_progress;
create policy weekly_progress_insert_assigned_student on public.weekly_progress for insert to authenticated
with check (
  entered_by_user_id = (select auth.uid())
  and private.can_access_student(student_id)
  and exists (
    select 1 from public.students s
    where s.id = student_id and s.school_id = weekly_progress.school_id
      and s.is_active = true and s.case_manager_id = weekly_progress.case_manager_id
  )
  and (
    private.is_school_admin(school_id)
    or private.is_student_case_manager(student_id)
    or private.is_assigned_data_entry(student_id)
  )
);

drop policy if exists weekly_progress_update_own_or_admin on public.weekly_progress;
create policy weekly_progress_update_own_or_case_manager on public.weekly_progress for update to authenticated
using (entered_by_user_id = (select auth.uid()) or private.is_school_admin(school_id) or private.is_student_case_manager(student_id))
with check (entered_by_user_id = (select auth.uid()) or private.is_school_admin(school_id) or private.is_student_case_manager(student_id));

create index if not exists case_managers_user_school_idx on public.case_managers(user_id, school_id) where is_active;
create index if not exists data_entry_people_user_school_idx on public.data_entry_people(user_id, school_id) where is_active;
create index if not exists data_entry_assignments_student_idx on public.data_entry_assignments(student_id) where is_active;
create index if not exists data_entry_assignments_case_manager_idx on public.data_entry_assignments(case_manager_id) where is_active;
create index if not exists data_entry_assignments_person_idx on public.data_entry_assignments(data_entry_person_id) where is_active;
create index if not exists weekly_progress_case_manager_idx on public.weekly_progress(case_manager_id);
create index if not exists weekly_progress_entered_by_user_idx on public.weekly_progress(entered_by_user_id);
