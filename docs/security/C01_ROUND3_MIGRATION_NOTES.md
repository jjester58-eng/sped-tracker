# C-01 Round 3: migration notes

Scope: second-pass findings N-1 (cross-district record movement), N-2 (membership
consent and account discovery), N-3 (untested triggers), N-4 (data-entry people
across campuses), L-3 (embedded transaction), C-06 (directory grant) and P-01
preparation (confirmed platform-admin identity, tenant seeds).

Nothing here has been applied to any hosted project.

## 1. Tenant-scoped table inventory

28 tables carry tenancy and now have the `zz_enforce_record_tenancy` trigger
(26 with `school_id`, 2 with only `district_id`). `schools.district_id` keeps the
C-01 trigger `prevent_school_district_transfer`. The new
`district_invitations` table also gets the tenancy trigger.

"Bound" means a composite key or validation trigger ties the reference to the
same campus. "Unbound" references can still point at another campus's row on
insert. They cannot be used to move records (school_id is immutable) and reads
of the referenced row remain under RLS, so they are integrity gaps, listed for a
follow-up.

> **Corrected after Round 4 (R4-01, R4-02).** This inventory missed
> `graduation_requirements` (tenant only through its plan), and calling the
> unbound references "integrity only" was wrong: they let one district's deletes
> cascade into, null out, or be blocked by another district's rows, and let a
> dual-district admin move a graduation requirement between districts. Round 5A
> binds every reference in the "Unbound" column below; see
> `R5A_MIGRATION_NOTES.md`.

| Table | Tenancy columns | Bound references | Unbound references |
| --- | --- | --- | --- |
| case_managers | school_id | user_id (district member, N-2) | none |
| class_periods | school_id | none | none |
| classes | school_id | data_entry_person_id (N-4) | class_period_id |
| course_offerings | school_id | none | none |
| course_selection_windows | school_id | none | none |
| data_entry_assignments | school_id | student_id, case_manager_id, data_entry_person_id (N-4) | class_id |
| data_entry_people | school_id | user_id (district member, N-2) | none |
| district_ai_assistant_settings | district_id | none | none |
| district_ai_usage | district_id, school_id (nullable, ON DELETE SET NULL) | none | school_id not tied to district_id |
| district_module_entitlements | district_id | none | none |
| goals | school_id | student_id | class_id |
| grade_promotion_reviews | school_id | student_id | none |
| graduation_plans | school_id | none | none |
| inclusion_assignments | school_id | existing validation trigger (scope not re-verified this round) | schedule_entry_id |
| master_schedule_entries | school_id | existing validation trigger (scope not re-verified this round) | none |
| meetings | school_id | student_id, case_manager_id | none |
| school_schedule_configs | school_id | none | none |
| student_course_history | school_id | student_id | repeat_of |
| student_course_request_items | school_id | none | request_id, course_offering_id |
| student_course_requests | school_id | student_id | window_id |
| student_enrollments | school_id | student_id | reentry_of |
| student_graduation_progress | school_id | student_id | graduation_plan_id |
| student_schedule_entries | school_id | student_id | teacher_id, course_offering_id, class_period_id, master_schedule_entry_id |
| student_status_history | school_id | student_id | none |
| students | school_id | case_manager_id | none |
| teachers | school_id | user_id (district member, N-2) | none |
| user_memberships | district_id, school_id (nullable) | (school_id, district_id) | none |
| weekly_progress | school_id | student_id, case_manager_id | class_id, goal_id, entered_by_id |

## 2. New migrations

| File | Purpose | Fails closed when |
| --- | --- | --- |
| 20261212130000_n1_lock_record_campus_and_district.sql | One `SECURITY DEFINER` trigger function on 28 tables: `district_id` and `school_id` immutable, `student_id` may not leave the district; no role or session exemption | inventory is not exactly 28 tables |
| 20261212131000_n4_bind_data_entry_people_to_campus.sql | Composite `(data_entry_person_id, school_id)` keys on assignments and classes | an existing row names a data-entry person from another campus |
| 20261212132000_c06_restore_student_directory_grant.sql | Re-grants only `private.get_scheduling_student_directory()` | never |
| 20261212140000_n2_membership_invitations_and_consent.sql | Invitations, acceptance, revoke, list; consent rule on membership policies; immutable membership user; member-only directory linking; append-only audit log | never (applies to future writes only) |
| 20261212150000_p01_require_confirmed_platform_admin_identity.sql | Platform admin requires a confirmed, non-SSO account; optional `user_id` pin | never (narrows who qualifies) |

## 3. Behavior changes people will notice

- **Campus transfers stop working.** No record (student, goal, staff row,
  membership) can change campus, even within one district. Annual moves between
  campuses (for example junior high to ninth-grade center) need the audited
  transfer workflow that does not exist yet. Today no app screen changes
  `school_id`, so no screen breaks; operators running SQL will be refused.
- **New staff join by invitation.** District and campus admins can no longer
  insert a membership for someone with no membership in their district. They
  create a `district_invitations` row; the person signs in with a confirmed
  email and calls `accept_district_invitation`. There is no invitation screen
  in the app yet. Existing memberships are unaffected, and admins can still add
  campuses or roles for people already in their district.
- **Directory rows link later.** Sign-up no longer links staff-directory rows.
  A row links when the person accepts an invitation, or when the row is created
  or its email edited while the person is already a confirmed district member.
- **The student directory works again** for teachers, schedulers and case
  managers (C-06).
- **Platform admins need a confirmed email** on a non-SSO account.

## 4. Historical migrations edited (content drift is intentional)

Supabase records migrations by version, not content. Environments that already
applied these files keep the original effects; clean rebuilds get the new ones.

| File | Change | Production effect |
| --- | --- | --- |
| 20261202125711_elevated_multischool_core.sql | Removed the tenant district row and two staff emails from the allowlist (this round) | none; rows stay |
| 20261205212825_enforce_district_module_entitlements.sql | Removed the tenant entitlement seed (this round) | none; rows stay |
| 20261205211813_seed_weatherford_initial_campuses.sql | No-op (round 2) | none; campuses stay |
| 20261206025918_seed_weatherford_2026_2027_schedule_configs.sql | No-op (round 2) | none; configs stay |
| 20261202130726_lock_down_rls_auto_enable.sql | Revoke only if the function exists (round 2) | none |
| 20261212090000_c01_enforce_district_tenant_boundaries.sql | Removed embedded BEGIN/COMMIT (this round) | not yet applied anywhere hosted |

Consequences:

- Do not run `supabase migration repair` or re-apply these versions to make
  production "match": production is expected to hold tenant rows that clean
  builds do not.
- New environments are bootstrapped with `docs/security/TENANT_BOOTSTRAP.md`.
- Production schema drift recorded earlier (P-06: grants not created by any
  migration) is still unmeasured. Diff a schema-and-privileges export of
  production against a clean build before relying on clean-build test results.

## 5. Before deploying

1. Run `docs/security/C01_PRODUCTION_PREFLIGHT.sql` on a read-only copy.
   Every BLOCKER query must return zero rows; decide each REVIEW row.
2. Confirm the hosted major version is 15 or later.
3. Confirm each allowlisted platform admin shows `qualifies` in preflight
   section 6, or they lose platform access when P-01 applies.
4. Decide how invitations are delivered (an admin screen and an email), since
   new staff cannot be added any other way except by a platform admin.
5. Apply to a disposable staging copy first and run
   `supabase/tests/run_c01_suite.sh` there.

## 6. Tests

`supabase/tests/run_c01_suite.sh` runs four suites and 25 mutation checks:

| Suite | Covers |
| --- | --- |
| c01_cross_district_isolation.sql | Original C-01 role, scope, module and district rules (fixtures now include prior memberships) |
| c01_record_district_immutability.sql | N-1 and N-3: shared case manager, dual-district admin, platform admin, service_role and owner cannot move any record; same-campus corrections and staff workflows still work |
| c01_membership_invitations.sql | N-2: consent, account discovery, invitation scope, acceptance failure modes, multi-district acceptance, audit log |
| c01_platform_admin_identity.sql | P-01: confirmed, non-SSO, pinned identity; forged profile, metadata and JWT claims; no tenant seeds |

Each mutation removes one protection in a rolled-back transaction and the run
fails unless the named suite then fails.

## 7. Remaining risks and open decisions

- **Not yet run on the real Supabase stack by the implementer.** Local runs
  used PostgreSQL 16 with a minimal Supabase shim; CI uses the Supabase CLI
  with PostgreSQL 17. CI results are the first real-stack evidence.
- **Same-district campus transfer workflow** must be designed (who approves,
  what moves with the student, audit) before the next campus rollover.
- **Invitation delivery and UI** do not exist; invitations are created by SQL
  or PostgREST today.
- **Unbound references** in the inventory (section 1): resolved in Round 5A
  (R4-01, R4-02). The original "integrity only" assessment was wrong; see the
  correction in section 1.
- **Platform admins can still provision memberships directly** (district
  bootstrap) and bypass the invitation flow; consider requiring invitations for
  them too once an onboarding screen exists.
- **P-01 is prepared, not complete:** allowlist entries are still matched by
  email unless pinned. Pin each production entry to its `user_id`
  (see TENANT_BOOTSTRAP.md) after deployment.
- **Superusers** can still disable triggers; this is inherent to PostgreSQL and
  is controlled by limiting who holds superuser or owner credentials.
