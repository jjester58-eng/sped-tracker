# Round 5A: cross-tenant reference integrity (R4-01, R4-02)

Scope: only the two Round 4 findings below. Nothing here has been applied to
any hosted project. All testing used a disposable local PostgreSQL 16 database
with a Supabase stand-in and fictional data.

| Finding | Fix |
| --- | --- |
| **R4-01** A dual-district admin could re-point a graduation requirement to another district's plan (`graduation_requirements` had no tenant column, so the N-1 trigger never covered it). | `20261212160000_r4_01_bind_graduation_requirements_to_plan_campus.sql` |
| **R4-02** Single-column references let a user point records at another district's or campus's objects; the other district's deletes then cascaded into, nulled out, or were blocked by those rows. | `20261212161000_r4_02_bind_tenant_references_to_campus.sql` |

## 1. What the migrations do

### R4-01: `graduation_requirements`

- Adds `school_id` (NOT NULL), derived from each requirement's own plan. This is
  a new column; no existing value is changed.
- Composite key `(graduation_plan_id, school_id) → graduation_plans (id, school_id)`,
  `ON DELETE CASCADE` (same as before).
- `fill_graduation_requirement_school` (BEFORE INSERT, runs as the caller): fills
  `school_id` from the plan when a caller omits it, so existing callers keep
  working. If the caller cannot see the plan, the insert fails closed.
- Attaches `zz_enforce_record_tenancy`, so `school_id` itself is immutable.

### R4-02: every other tenant-implying reference

Each single-column reference below is now also covered by a composite key that
includes the tenant column. A composite key is checked on INSERT and UPDATE for
every role, including `service_role`, the table owner and SECURITY DEFINER
functions. ON DELETE actions mirror the existing keys; `SET NULL` clears only
the reference column, never `school_id`.

| Reference | Must match | ON DELETE |
| --- | --- | --- |
| classes.class_period_id | campus | SET NULL (class_period_id) |
| data_entry_assignments.class_id | campus | CASCADE |
| goals.class_id | campus | SET NULL (class_id) |
| weekly_progress.goal_id | campus | SET NULL (goal_id) |
| weekly_progress.class_id | campus | SET NULL (class_id) |
| weekly_progress.entered_by_id | campus | SET NULL (entered_by_id) |
| master_schedule_entries.teacher_id | campus | RESTRICT |
| master_schedule_entries.class_period_id | campus | RESTRICT |
| inclusion_assignments.schedule_entry_id | campus | CASCADE |
| inclusion_assignments.inclusion_teacher_id | campus | RESTRICT |
| inclusion_assignments.class_period_id | campus | RESTRICT |
| student_schedule_entries.class_period_id | campus | RESTRICT |
| student_schedule_entries.course_offering_id | campus | SET NULL (course_offering_id) |
| student_schedule_entries.master_schedule_entry_id | campus | SET NULL (master_schedule_entry_id) |
| student_schedule_entries.teacher_id | campus | SET NULL (teacher_id) |
| student_course_requests.window_id | campus | CASCADE |
| student_course_request_items.request_id | campus | CASCADE |
| student_course_request_items.course_offering_id | campus | RESTRICT |
| student_graduation_progress.graduation_plan_id | campus | SET NULL (graduation_plan_id) |
| student_course_history.repeat_of | campus | SET NULL (repeat_of) |
| student_enrollments.reentry_of | campus | SET NULL (reentry_of) |
| district_ai_usage.school_id | district (`schools.district_id`) | SET NULL (school_id) |
| district_invitations.membership_id | district | SET NULL (membership_id) |
| district_invitations.membership_id | campus, when the invitation has one | SET NULL (membership_id) |

Supporting `UNIQUE (id, tenant)` constraints are added to class_periods,
classes, teachers, goals, master_schedule_entries, course_offerings,
course_selection_windows, student_course_history, student_enrollments,
graduation_plans and user_memberships (both `(id, district_id)` and
`(id, school_id)`). Each contains the primary key, so none restricts existing
data.

Because no cross-tenant link can exist any more, a delete and its CASCADE /
SET NULL / RESTRICT action can only reach rows of the same tenant. The older
single-column keys are left in place.

**Audit method.** Every foreign key in `public` was listed from the catalog. A
reference was treated as tenant-implying when the child and parent tables share
a tenant column (`schools` counts as carrying `district_id`). The migration ends
with a catalog guard, `private.unbound_tenant_references()`, which fails the
migration if any such reference is still unbound; the regression suite runs the
same check, so a reference added later without a tenant binding fails CI.

**Deliberately not bound here.**
- `user_profiles.active_school_id`: a per-user preference with no tenant
  column of its own; tracked as R4-08.
- `membership_audit_events`: append-only log with no foreign keys by design.
- Within-tenant consistency (for example, that a progress row's goal belongs to
  the same *student*) is not a tenancy question and is unchanged.

## 2. Behavior changes

- Any write that links a record to an object on **another campus, even in the
  same district,** is refused with a foreign-key error naming the key. Every
  referenced object here is campus-scoped and the application only offers
  same-campus choices, so no legitimate screen is expected to hit this.
- A delete in one district can no longer remove, rewrite or be blocked by rows
  of another district.
- `graduation_requirements` has a new `school_id` column. Callers that do not
  send it are unaffected; `types/supabase.ts` and `lib/database.types.ts` do not
  include this table, so no generated types change.

## 3. Before applying to a hosted project

1. Run `docs/security/R5A_REFERENCE_PREFLIGHT.sql` (read-only) with
   `ON_ERROR_STOP`. Section 1 must be empty: each row there is an existing
   cross-tenant link, classified CROSS-DISTRICT or CROSS-CAMPUS. Decide each with
   the owning campus and fix it deliberately; the migration will not.
2. If section 1 is not empty, `20261212161000` aborts with a per-reference count
   and changes nothing. `20261212160000` is independent and applies on its own.
3. Section 3 (name collisions) must be empty. Section 4 shows the current keys on
   the affected tables, for drift review.
4. Each migration runs in one transaction and takes table locks that block
   writes (the unique constraints, the new column and the keys), held until it
   commits. The tables are small, so this should be brief; apply outside school
   hours anyway.

## 4. Tests

- New suite `supabase/tests/c01_reference_tenancy.sql`. Two fictional districts,
  three campuses. It reproduces each Round 4 attack as the original user (single-district case
  manager, course-planning scheduler, campus admin, dual-district admin). It
  then checks every bound reference as `service_role`: cross-district UPDATE,
  same-district cross-campus UPDATE, and cross-district INSERT. Each denial must
  come from the exact key that should refuse it. The suite also covers:
  - requirement `school_id` fill and immutability
  - district-level invitations and AI usage
  - deletes on the District B side that must neither touch nor be blocked by District A
  - same-campus positive controls (goal editing, the progress RPC, scheduling, inclusion, course requests)
  - a final catalog check
- `run_c01_suite.sh` runs it and 30 new mutation checks:
  - each new key
  - the two N-4 keys, which Round 4 showed were untested
  - the fill trigger
  - the requirement tenancy trigger
  - the catalog checker

  Each mutation was confirmed to fail on a `C01 FAIL` assertion about the
  protection it removes, not on an unrelated error.

## 5. Observed, not changed (outside R5A scope)

- `app/master-schedule/page.tsx` (line 249) and
  `app/inclusion-support/page.tsx` (line 77) insert schedule and inclusion rows
  without `school_id`. The column is NOT NULL with no default, so these inserts
  look like they fail today, independent of this round. Confirm in staging.
- Round 4 mutations M03–M08 (tenancy trigger on six tables), M16 and M21 still
  survive all suites; they belong to the N-1/N-2 test work, not R4-01/R4-02.
- Delete-then-re-insert of a record under the same id in another district
  (Round 4 C6) is still possible for someone with write access in both; it
  creates a new record rather than moving a linked one.
- Fidelity: PostgreSQL 16 and a Supabase stand-in, not the PG17 / GoTrue /
  PostgREST stack used by CI.
