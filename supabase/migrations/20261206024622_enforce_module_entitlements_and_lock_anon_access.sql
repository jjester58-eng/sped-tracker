
create or replace function private.has_school_module_access_any(
  p_school_id uuid,
  p_modules text[],
  p_student_module text default null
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
      where s.id = p_school_id
        and s.is_active = true
        and (
          exists (
            select 1
            from unnest(coalesce(p_modules, array[]::text[])) as requested(module_key)
            where private.has_school_access(s.id, requested.module_key)
          )
          or (
            p_student_module is not null
            and private.is_student_in_school(s.id)
            and private.has_district_module_access(s.district_id, p_student_module)
          )
        )
    );
$function$;

revoke all on function private.has_school_module_access_any(uuid,text[],text) from public, anon;
grant execute on function private.has_school_module_access_any(uuid,text[],text) to authenticated;

-- Remove anonymous table/sequence access. The application uses authenticated staff/student sessions.
revoke all privileges on all tables in schema public from anon;
revoke all privileges on all sequences in schema public from anon;
-- Authenticated users need row-scoped DML, not schema-changing or trigger-related table privileges.
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- Restrictive policies add an entitlement gate on top of existing row-scope policies.
-- Existing permissive policies still decide WHICH rows a user may access.
create policy entitlement_gate_case_managers on public.case_managers
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['case_management']))
  with check (private.has_school_module_access_any(school_id, array['case_management']));

create policy entitlement_gate_class_periods on public.class_periods
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['scheduling','inclusion']))
  with check (private.has_school_module_access_any(school_id, array['scheduling','inclusion']));

create policy entitlement_gate_classes on public.classes
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management','case_management','scheduling']))
  with check (private.has_school_module_access_any(school_id, array['student_management','case_management','scheduling']));

create policy entitlement_gate_course_offerings on public.course_offerings
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['scheduling','course_planning'], 'course_planning'))
  with check (private.has_school_module_access_any(school_id, array['scheduling','course_planning']));

create policy entitlement_gate_course_selection_windows on public.course_selection_windows
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['course_planning'], 'course_planning'))
  with check (private.has_school_module_access_any(school_id, array['course_planning']));

create policy entitlement_gate_data_entry_assignments on public.data_entry_assignments
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['data_entry']))
  with check (private.has_school_module_access_any(school_id, array['data_entry']));

create policy entitlement_gate_data_entry_people on public.data_entry_people
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['data_entry']))
  with check (private.has_school_module_access_any(school_id, array['data_entry']));

create policy entitlement_gate_goals on public.goals
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['case_management'], 'student_portal'))
  with check (private.has_school_module_access_any(school_id, array['case_management']));

create policy entitlement_gate_grade_promotion_reviews on public.grade_promotion_reviews
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['graduation_tracking']))
  with check (private.has_school_module_access_any(school_id, array['graduation_tracking']));

create policy entitlement_gate_graduation_plans on public.graduation_plans
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['graduation_tracking','course_planning'], 'graduation_tracking'))
  with check (private.has_school_module_access_any(school_id, array['graduation_tracking','course_planning']));

create policy entitlement_gate_graduation_requirements on public.graduation_requirements
  as restrictive for all to authenticated
  using (
    exists (
      select 1 from public.graduation_plans gp
      where gp.id = graduation_requirements.graduation_plan_id
        and private.has_school_module_access_any(gp.school_id, array['graduation_tracking'], 'graduation_tracking')
    )
  )
  with check (
    exists (
      select 1 from public.graduation_plans gp
      where gp.id = graduation_requirements.graduation_plan_id
        and private.has_school_module_access_any(gp.school_id, array['graduation_tracking'])
    )
  );

create policy entitlement_gate_inclusion_assignments on public.inclusion_assignments
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['inclusion','scheduling']))
  with check (private.has_school_module_access_any(school_id, array['inclusion','scheduling']));

create policy entitlement_gate_master_schedule_entries on public.master_schedule_entries
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['scheduling']))
  with check (private.has_school_module_access_any(school_id, array['scheduling']));

create policy entitlement_gate_meetings on public.meetings
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['case_management']))
  with check (private.has_school_module_access_any(school_id, array['case_management']));

-- District administrators retain the ability to configure campus scheduling models,
-- even before a district activates the scheduling module.
create policy entitlement_gate_school_schedule_configs on public.school_schedule_configs
  as restrictive for all to authenticated
  using (
    private.has_school_module_access_any(school_id, array['scheduling'])
    or exists (select 1 from public.schools s where s.id = school_schedule_configs.school_id and private.is_district_admin(s.district_id))
  )
  with check (
    private.has_school_module_access_any(school_id, array['scheduling'])
    or exists (select 1 from public.schools s where s.id = school_schedule_configs.school_id and private.is_district_admin(s.district_id))
  );

create policy entitlement_gate_student_course_history on public.student_course_history
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['course_planning','graduation_tracking'], 'course_planning'))
  with check (private.has_school_module_access_any(school_id, array['course_planning','graduation_tracking']));

create policy entitlement_gate_student_course_requests on public.student_course_requests
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['course_planning'], 'course_planning'))
  with check (private.has_school_module_access_any(school_id, array['course_planning']));

create policy entitlement_gate_student_course_request_items on public.student_course_request_items
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['course_planning'], 'course_planning'))
  with check (private.has_school_module_access_any(school_id, array['course_planning']));

create policy entitlement_gate_student_enrollments on public.student_enrollments
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management'], 'student_portal'))
  with check (private.has_school_module_access_any(school_id, array['student_management']));

create policy entitlement_gate_student_graduation_progress on public.student_graduation_progress
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['graduation_tracking'], 'graduation_tracking'))
  with check (private.has_school_module_access_any(school_id, array['graduation_tracking']));

create policy entitlement_gate_student_schedule_entries on public.student_schedule_entries
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['scheduling']))
  with check (private.has_school_module_access_any(school_id, array['scheduling']));

create policy entitlement_gate_student_status_history on public.student_status_history
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management'], 'student_portal'))
  with check (private.has_school_module_access_any(school_id, array['student_management']));

create policy entitlement_gate_students on public.students
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management','case_management','data_entry','scheduling','course_planning','graduation_tracking','inclusion'], 'student_portal'))
  with check (private.has_school_module_access_any(school_id, array['student_management','case_management']));

create policy entitlement_gate_teachers on public.teachers
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['scheduling','inclusion','student_management']))
  with check (private.has_school_module_access_any(school_id, array['scheduling','inclusion','student_management']));

create policy entitlement_gate_weekly_progress on public.weekly_progress
  as restrictive for all to authenticated
  using (private.has_school_module_access_any(school_id, array['case_management','data_entry']))
  with check (private.has_school_module_access_any(school_id, array['case_management','data_entry']));
