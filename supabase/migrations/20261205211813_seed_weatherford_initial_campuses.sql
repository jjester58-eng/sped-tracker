
insert into public.schools (district_id, name, school_code, school_type, timezone, is_active)
values
  ('a5f2e94d-f9b5-4e0f-b173-8a69bfaa4335', 'WHS', 'WHS', 'high_school', 'America/Chicago', true),
  ('a5f2e94d-f9b5-4e0f-b173-8a69bfaa4335', 'NGC', 'NGC', 'ninth_grade_center', 'America/Chicago', true),
  ('a5f2e94d-f9b5-4e0f-b173-8a69bfaa4335', 'Hall', 'HALL', 'junior_high', 'America/Chicago', true),
  ('a5f2e94d-f9b5-4e0f-b173-8a69bfaa4335', 'Tison', 'TISON', 'junior_high', 'America/Chicago', true)
on conflict (district_id, name) do nothing;
