
drop policy if exists student_course_items_student_delete on public.student_course_request_items;
create policy student_course_items_student_delete
on public.student_course_request_items
for delete to authenticated
using (
  exists (
    select 1
    from public.student_course_requests r
    join public.course_selection_windows w on w.id = r.window_id
    where r.id = student_course_request_items.request_id
      and r.status in ('draft','returned')
      and private.is_student_self(r.student_id)
      and w.is_open = true
      and (w.opens_at is null or w.opens_at <= now())
      and (w.closes_at is null or w.closes_at >= now())
  )
);

drop policy if exists student_course_items_student_insert on public.student_course_request_items;
create policy student_course_items_student_insert
on public.student_course_request_items
for insert to authenticated
with check (
  exists (
    select 1
    from public.student_course_requests r
    join public.course_selection_windows w on w.id = r.window_id
    join public.course_offerings o
      on o.id = student_course_request_items.course_offering_id
     and o.school_id = r.school_id
    where r.id = student_course_request_items.request_id
      and r.school_id = student_course_request_items.school_id
      and r.status in ('draft','returned')
      and private.is_student_self(r.student_id)
      and w.school_id = r.school_id
      and w.is_open = true
      and (w.opens_at is null or w.opens_at <= now())
      and (w.closes_at is null or w.closes_at >= now())
      and o.is_active = true
  )
);

drop policy if exists student_course_items_student_update on public.student_course_request_items;
create policy student_course_items_student_update
on public.student_course_request_items
for update to authenticated
using (
  exists (
    select 1
    from public.student_course_requests r
    join public.course_selection_windows w on w.id = r.window_id
    where r.id = student_course_request_items.request_id
      and r.status in ('draft','returned')
      and private.is_student_self(r.student_id)
      and w.is_open = true
      and (w.opens_at is null or w.opens_at <= now())
      and (w.closes_at is null or w.closes_at >= now())
  )
)
with check (
  exists (
    select 1
    from public.student_course_requests r
    join public.course_selection_windows w on w.id = r.window_id
    join public.course_offerings o
      on o.id = student_course_request_items.course_offering_id
     and o.school_id = r.school_id
    where r.id = student_course_request_items.request_id
      and r.school_id = student_course_request_items.school_id
      and r.status in ('draft','returned')
      and private.is_student_self(r.student_id)
      and w.school_id = r.school_id
      and w.is_open = true
      and (w.opens_at is null or w.opens_at <= now())
      and (w.closes_at is null or w.closes_at >= now())
      and o.is_active = true
  )
);

create policy school_schedule_configs_member_read
on public.school_schedule_configs
for select to authenticated
using (private.has_school_access(school_id, null));

create or replace function private.submit_student_course_request_impl(p_request_id uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_student_id uuid;
  v_school_id uuid;
  v_window_id uuid;
  v_max_electives integer;
  v_electives integer;
  v_total integer;
  v_invalid_count integer;
  v_grade_level text;
begin
  select r.student_id, r.school_id, r.window_id, w.elective_choices_allowed
    into v_student_id, v_school_id, v_window_id, v_max_electives
  from public.student_course_requests r
  join public.course_selection_windows w on w.id = r.window_id
  where r.id = p_request_id
    and r.status in ('draft','returned')
    and w.school_id = r.school_id
    and w.is_open = true
    and (w.opens_at is null or w.opens_at <= now())
    and (w.closes_at is null or w.closes_at >= now())
  for update of r;

  if v_student_id is null or not private.is_student_self(v_student_id) then
    raise exception 'This course selection cannot be submitted by this account or the selection window is closed';
  end if;

  select s.grade_level into v_grade_level
  from public.students s
  where s.id = v_student_id
    and s.school_id = v_school_id
    and s.is_active = true
  for share;

  select count(*),
         count(*) filter (where i.choice_type = 'elective')
    into v_total, v_electives
  from public.student_course_request_items i
  where i.request_id = p_request_id
    and i.school_id = v_school_id;

  if v_total = 0 then
    raise exception 'Choose at least one course before submitting';
  end if;

  if v_electives > v_max_electives then
    raise exception 'Choose no more than % elective courses', v_max_electives;
  end if;

  select count(*) into v_invalid_count
  from public.student_course_request_items i
  left join public.course_offerings o
    on o.id = i.course_offering_id
   and o.school_id = v_school_id
  where i.request_id = p_request_id
    and (
      o.id is null
      or o.is_active is not true
      or (cardinality(o.grade_levels) > 0
          and (v_grade_level is null or not (v_grade_level = any(o.grade_levels))))
    );

  if v_invalid_count > 0 then
    raise exception 'One or more selected courses are no longer active or are not available for this grade level';
  end if;

  update public.student_course_requests
     set status = 'submitted',
         submitted_at = now(),
         updated_at = now()
   where id = p_request_id
     and status in ('draft','returned');

  if not found then
    raise exception 'The course request changed before submission. Refresh and try again.';
  end if;

  return true;
end;
$function$;
