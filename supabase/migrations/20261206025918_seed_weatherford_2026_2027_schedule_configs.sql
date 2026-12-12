insert into public.school_schedule_configs (school_id, school_year, schedule_model, cycle_days, periods_per_day, periods_per_cycle, max_student_courses_per_cycle, rotation_labels, is_active, settings)
select s.id, '2026-2027', 'block', 2, 8, 8, 8, array['A','B']::text[], true,
  '{"periods":[{"period":1,"meeting_pattern":"daily"},{"period":2,"meeting_pattern":"A"},{"period":3,"meeting_pattern":"B"},{"period":4,"meeting_pattern":"A"},{"period":5,"meeting_pattern":"B"},{"period":6,"meeting_pattern":"A"},{"period":7,"meeting_pattern":"B"},{"period":8,"meeting_pattern":"daily"}],"meetings_per_day":5}'::jsonb
from public.schools s
where exists (
  select 1 from public.districts d
  where d.id = s.district_id and d.slug = 'weatherford-isd'
) and s.school_code in ('WHS','NGC')
on conflict (school_id, school_year) do update set
  schedule_model=excluded.schedule_model, cycle_days=excluded.cycle_days,
  periods_per_day=excluded.periods_per_day, periods_per_cycle=excluded.periods_per_cycle,
  max_student_courses_per_cycle=excluded.max_student_courses_per_cycle,
  rotation_labels=excluded.rotation_labels, is_active=true, settings=excluded.settings, updated_at=now();

insert into public.school_schedule_configs (school_id, school_year, schedule_model, cycle_days, periods_per_day, periods_per_cycle, max_student_courses_per_cycle, rotation_labels, is_active, settings)
select s.id, '2026-2027', 'traditional', 1, 8, 8, 7, array['Daily']::text[], true,
  '{"periods":[{"period":1,"meeting_pattern":"daily","period_type":"advisory","counts_as_instructional_course":false},{"period":2,"meeting_pattern":"daily","period_type":"instructional","counts_as_instructional_course":true},{"period":3,"meeting_pattern":"daily","period_type":"instructional","counts_as_instructional_course":true},{"period":4,"meeting_pattern":"daily","period_type":"instructional","counts_as_instructional_course":true},{"period":5,"meeting_pattern":"daily","period_type":"instructional","counts_as_instructional_course":true},{"period":6,"meeting_pattern":"daily","period_type":"instructional","counts_as_instructional_course":true},{"period":7,"meeting_pattern":"daily","period_type":"instructional","counts_as_instructional_course":true},{"period":8,"meeting_pattern":"daily","period_type":"instructional","counts_as_instructional_course":true}],"advisory_period":1,"instructional_periods":[2,3,4,5,6,7,8]}'::jsonb
from public.schools s
where exists (
  select 1 from public.districts d
  where d.id = s.district_id and d.slug = 'weatherford-isd'
) and s.school_code in ('HALL','TISON')
on conflict (school_id, school_year) do update set
  schedule_model=excluded.schedule_model, cycle_days=excluded.cycle_days,
  periods_per_day=excluded.periods_per_day, periods_per_cycle=excluded.periods_per_cycle,
  max_student_courses_per_cycle=excluded.max_student_courses_per_cycle,
  rotation_labels=excluded.rotation_labels, is_active=true, settings=excluded.settings, updated_at=now();