-- Seed Weatherford's known campus layout only when the district has been
-- provisioned. Resolve the tenant by its stable slug, never by a production UUID.
INSERT INTO public.schools
  (district_id, name, school_code, school_type, timezone, is_active)
SELECT
  d.id,
  campus.name,
  campus.school_code,
  campus.school_type,
  'America/Chicago',
  true
FROM public.districts d
CROSS JOIN (
  VALUES
    ('WHS', 'WHS', 'high_school'),
    ('NGC', 'NGC', 'ninth_grade_center'),
    ('Hall', 'HALL', 'junior_high'),
    ('Tison', 'TISON', 'junior_high')
) AS campus(name, school_code, school_type)
WHERE d.slug = 'weatherford-isd'
ON CONFLICT (district_id, name) DO NOTHING;
