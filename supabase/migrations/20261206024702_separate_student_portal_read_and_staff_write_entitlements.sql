
drop policy entitlement_gate_goals on public.goals;
create policy entitlement_gate_goals_read on public.goals
  as restrictive for select to authenticated
  using (private.has_school_module_access_any(school_id, array['case_management'], 'student_portal'));
create policy entitlement_gate_goals_insert on public.goals
  as restrictive for insert to authenticated
  with check (private.has_school_module_access_any(school_id, array['case_management']));
create policy entitlement_gate_goals_update on public.goals
  as restrictive for update to authenticated
  using (private.has_school_module_access_any(school_id, array['case_management']))
  with check (private.has_school_module_access_any(school_id, array['case_management']));
create policy entitlement_gate_goals_delete on public.goals
  as restrictive for delete to authenticated
  using (private.has_school_module_access_any(school_id, array['case_management']));

drop policy entitlement_gate_students on public.students;
create policy entitlement_gate_students_read on public.students
  as restrictive for select to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management','case_management','data_entry','scheduling','course_planning','graduation_tracking','inclusion'], 'student_portal'));
create policy entitlement_gate_students_insert on public.students
  as restrictive for insert to authenticated
  with check (private.has_school_module_access_any(school_id, array['student_management','case_management']));
create policy entitlement_gate_students_update on public.students
  as restrictive for update to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management','case_management']))
  with check (private.has_school_module_access_any(school_id, array['student_management','case_management']));
create policy entitlement_gate_students_delete on public.students
  as restrictive for delete to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management']));

drop policy entitlement_gate_student_enrollments on public.student_enrollments;
create policy entitlement_gate_student_enrollments_read on public.student_enrollments
  as restrictive for select to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management'], 'student_portal'));
create policy entitlement_gate_student_enrollments_insert on public.student_enrollments
  as restrictive for insert to authenticated
  with check (private.has_school_module_access_any(school_id, array['student_management']));
create policy entitlement_gate_student_enrollments_update on public.student_enrollments
  as restrictive for update to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management']))
  with check (private.has_school_module_access_any(school_id, array['student_management']));
create policy entitlement_gate_student_enrollments_delete on public.student_enrollments
  as restrictive for delete to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management']));

drop policy entitlement_gate_student_status_history on public.student_status_history;
create policy entitlement_gate_student_status_history_read on public.student_status_history
  as restrictive for select to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management'], 'student_portal'));
create policy entitlement_gate_student_status_history_insert on public.student_status_history
  as restrictive for insert to authenticated
  with check (private.has_school_module_access_any(school_id, array['student_management']));
create policy entitlement_gate_student_status_history_update on public.student_status_history
  as restrictive for update to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management']))
  with check (private.has_school_module_access_any(school_id, array['student_management']));
create policy entitlement_gate_student_status_history_delete on public.student_status_history
  as restrictive for delete to authenticated
  using (private.has_school_module_access_any(school_id, array['student_management']));
