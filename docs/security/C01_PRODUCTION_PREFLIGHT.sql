-- C-01 / N-1 / N-2 / N-4 / P-01 production preflight. READ ONLY.
--
-- Run against a read-only replica or a restored copy of production metadata,
-- by an operator, before applying migrations 20261212090000 through
-- 20261212150000. Every statement is a SELECT inside a READ ONLY transaction
-- that is rolled back. Nothing is written.
--
-- Interpretation: every query should return zero rows unless marked REVIEW.
-- A non-empty result in a BLOCKER query will make a migration abort (it fails
-- closed); fix or decide on each row first. REVIEW queries do not block a
-- migration but need a human decision.

BEGIN TRANSACTION READ ONLY;

-- 0. Environment --------------------------------------------------------------
-- BLOCKER if major version < 15 (ON DELETE SET NULL (column) needs PG 15+).
SELECT current_setting('server_version_num')::int / 10000 AS postgres_major_version;

-- BLOCKER for 20261212130000 if this is not 28 (the migration verifies the
-- tenant-table inventory and aborts on drift). List and count:
SELECT c.relname AS tenant_scoped_table
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'schools'
  AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid
              AND a.attname IN ('school_id', 'district_id') AND NOT a.attisdropped)
ORDER BY 1;

-- 1. Memberships (20261212090000) -------------------------------------------
-- BLOCKER: rows that violate the new scope checks or campus/district pairing.
SELECT m.id, m.user_id, m.role, m.district_id, m.school_id,
       CASE
         WHEN m.role = 'district_admin' AND m.school_id IS NOT NULL THEN 'district_admin scoped to a campus'
         WHEN m.role = 'school_admin' AND m.school_id IS NULL THEN 'district-wide school_admin'
         ELSE 'campus belongs to another district'
       END AS problem
FROM public.user_memberships m
WHERE (m.role = 'district_admin' AND m.school_id IS NOT NULL)
   OR (m.role = 'school_admin' AND m.school_id IS NULL)
   OR (m.school_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.schools s
         WHERE s.id = m.school_id AND s.district_id = m.district_id));

-- 2. Case managers on another campus (20261212090000) -------------------------
-- BLOCKER: each row fails a composite (case_manager_id, school_id) key.
SELECT 'students' AS table_name, x.id, x.school_id, c.school_id AS case_manager_school_id
FROM public.students x JOIN public.case_managers c ON c.id = x.case_manager_id
WHERE c.school_id <> x.school_id
UNION ALL
SELECT 'weekly_progress', x.id, x.school_id, c.school_id
FROM public.weekly_progress x JOIN public.case_managers c ON c.id = x.case_manager_id
WHERE c.school_id <> x.school_id
UNION ALL
SELECT 'meetings', x.id, x.school_id, c.school_id
FROM public.meetings x JOIN public.case_managers c ON c.id = x.case_manager_id
WHERE c.school_id <> x.school_id
UNION ALL
SELECT 'data_entry_assignments', x.id, x.school_id, c.school_id
FROM public.data_entry_assignments x JOIN public.case_managers c ON c.id = x.case_manager_id
WHERE c.school_id <> x.school_id;

-- 3. Data-entry people on another campus (20261212131000) ---------------------
-- BLOCKER: each row fails a composite (data_entry_person_id, school_id) key.
SELECT 'data_entry_assignments' AS table_name, x.id, x.school_id, p.school_id AS person_school_id
FROM public.data_entry_assignments x JOIN public.data_entry_people p ON p.id = x.data_entry_person_id
WHERE p.school_id <> x.school_id
UNION ALL
SELECT 'classes', x.id, x.school_id, p.school_id
FROM public.classes x JOIN public.data_entry_people p ON p.id = x.data_entry_person_id
WHERE p.school_id <> x.school_id;

-- 4. Records already outside their student's district (N-1 evidence) ----------
-- REVIEW: N-1 only blocks future moves. Any row here may be the result of an
-- earlier cross-district move and should be investigated before go-live.
SELECT t.table_name, t.id, t.record_district, t.student_district
FROM (
  SELECT 'goals' AS table_name, x.id, rs.district_id AS record_district, ss.district_id AS student_district
  FROM public.goals x JOIN public.schools rs ON rs.id = x.school_id
  JOIN public.students st ON st.id = x.student_id JOIN public.schools ss ON ss.id = st.school_id
  UNION ALL
  SELECT 'weekly_progress', x.id, rs.district_id, ss.district_id
  FROM public.weekly_progress x JOIN public.schools rs ON rs.id = x.school_id
  JOIN public.students st ON st.id = x.student_id JOIN public.schools ss ON ss.id = st.school_id
  UNION ALL
  SELECT 'meetings', x.id, rs.district_id, ss.district_id
  FROM public.meetings x JOIN public.schools rs ON rs.id = x.school_id
  JOIN public.students st ON st.id = x.student_id JOIN public.schools ss ON ss.id = st.school_id
  UNION ALL
  SELECT 'data_entry_assignments', x.id, rs.district_id, ss.district_id
  FROM public.data_entry_assignments x JOIN public.schools rs ON rs.id = x.school_id
  JOIN public.students st ON st.id = x.student_id JOIN public.schools ss ON ss.id = st.school_id
) t
WHERE t.record_district <> t.student_district;

-- Note: student_status_history records status and grade changes only, and no
-- table recorded campus changes before this release, so earlier campus moves
-- of records without a student (for example teachers or case managers) cannot
-- be detected from history. Compare against a backup if that matters.

-- 5. Directory links that may lack consent (N-2) ------------------------------
-- REVIEW: a directory row linked to an account that has no membership in the
-- row's district (created by the old global email auto-link, or by an admin
-- writing user_id). New writes like this are now refused; existing ones stay.
SELECT 'case_managers' AS table_name, d.id, d.school_id, d.email, d.user_id, lower(u.email) AS account_email
FROM public.case_managers d
JOIN public.schools s ON s.id = d.school_id
LEFT JOIN auth.users u ON u.id = d.user_id
WHERE d.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.user_memberships m WHERE m.user_id = d.user_id AND m.district_id = s.district_id)
UNION ALL
SELECT 'teachers', d.id, d.school_id, d.email, d.user_id, lower(u.email)
FROM public.teachers d
JOIN public.schools s ON s.id = d.school_id
LEFT JOIN auth.users u ON u.id = d.user_id
WHERE d.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.user_memberships m WHERE m.user_id = d.user_id AND m.district_id = s.district_id)
UNION ALL
SELECT 'data_entry_people', d.id, d.school_id, d.email, d.user_id, lower(u.email)
FROM public.data_entry_people d
JOIN public.schools s ON s.id = d.school_id
LEFT JOIN auth.users u ON u.id = d.user_id
WHERE d.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.user_memberships m WHERE m.user_id = d.user_id AND m.district_id = s.district_id);

-- REVIEW: directory rows linked to an account whose email differs from the row,
-- or whose email was never confirmed.
SELECT 'case_managers' AS table_name, d.id, d.email, lower(u.email) AS account_email, u.email_confirmed_at
FROM public.case_managers d JOIN auth.users u ON u.id = d.user_id
WHERE lower(coalesce(d.email, '')) <> lower(coalesce(u.email, '')) OR u.email_confirmed_at IS NULL
UNION ALL
SELECT 'teachers', d.id, d.email, lower(u.email), u.email_confirmed_at
FROM public.teachers d JOIN auth.users u ON u.id = d.user_id
WHERE lower(coalesce(d.email, '')) <> lower(coalesce(u.email, '')) OR u.email_confirmed_at IS NULL
UNION ALL
SELECT 'data_entry_people', d.id, d.email, lower(u.email), u.email_confirmed_at
FROM public.data_entry_people d JOIN auth.users u ON u.id = d.user_id
WHERE lower(coalesce(d.email, '')) <> lower(coalesce(u.email, '')) OR u.email_confirmed_at IS NULL;

-- REVIEW: people with active memberships in more than one district. Confirm
-- each is an intended shared-service arrangement.
SELECT m.user_id, lower(u.email) AS email, array_agg(DISTINCT m.district_id) AS districts
FROM public.user_memberships m LEFT JOIN auth.users u ON u.id = m.user_id
WHERE m.is_active
GROUP BY m.user_id, u.email
HAVING count(DISTINCT m.district_id) > 1;

-- REVIEW: active memberships held by accounts with unconfirmed email.
SELECT m.id, m.user_id, lower(u.email) AS email, m.role, m.district_id, m.school_id
FROM public.user_memberships m JOIN auth.users u ON u.id = m.user_id
WHERE m.is_active AND u.email_confirmed_at IS NULL;

-- 6. Platform administrators (20261212150000) ---------------------------------
-- REVIEW: allowlist entries that will NOT qualify after P-01 (no account,
-- unconfirmed email, SSO account). These people lose platform-admin access.
SELECT a.email, a.active,
       u.id AS user_id,
       u.email_confirmed_at,
       COALESCE(u.is_sso_user, false) AS is_sso_user,
       CASE
         WHEN u.id IS NULL THEN 'no account with this email'
         WHEN u.email_confirmed_at IS NULL THEN 'email not confirmed'
         WHEN COALESCE(u.is_sso_user, false) THEN 'SSO account'
         ELSE 'qualifies'
       END AS status_after_p01
FROM public.platform_admin_allowlist a
LEFT JOIN auth.users u ON lower(u.email) = lower(a.email)
WHERE a.active
ORDER BY 1;

ROLLBACK;
