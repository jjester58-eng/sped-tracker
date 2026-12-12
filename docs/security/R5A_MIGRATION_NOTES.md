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
a tenant column (`schools` counts as carrying `district_id`).

### Catalog guard: `private.unbound_tenant_references()` (revised in Rounds 5A.1 and 5A.2)

The first version only checked that some validated key *contained* the right
child column names, and only looked at single-column keys inside `public`. The
independent review showed that swapped or wrongly mapped keys passed it (F1) and
that whole kinds of new reference were invisible to it (F2). It was rewritten.
The Round 5A.1 review then found that N1 ignored extra nullable columns in a
binding key (B-1), that several rules had no test (B-2), and that exceptions
ignored the tenant column (B-3); Round 5A.2 fixed those.

**What it inspects.** Every foreign key, of any arity, in every schema except
`pg_*` and `information_schema`, read as its actual (child column → parent
column) pairs from `unnest(conkey, confkey)`. Column order in the key
definition does not matter; the pairing does. Tenant columns are recognised by
name: `school_id` (campus) and `district_id` (district). `public.schools` (whose
`id` is a campus) and `public.districts` (whose `id` is a district) are the
tenant roots.

**Rules.** It reports:

| Rule | Reported when |
| --- | --- |
| M1 | a child tenant column maps to anything other than the same-named parent tenant column (or `schools.id` / `schools.district_id` / `districts.id` for a root) |
| M2 | a non-tenant child column maps onto a parent tenant column |
| B1 | campus child → campus parent: no single validated key pairs the reference with `school_id → school_id` (and `district_id → district_id` when both tables carry it) |
| B2 | district child → campus parent: bound by `district_id → district_id`; reported outright when the parent has no `district_id` |
| B3 | child without `district_id` → district-only parent: reported (cannot be bound) |
| B4 | `child.school_id → schools.id` must also bind `district_id` when the child has one; any other column into a root is reported |
| B5 | a child with no tenant column references a tenant-scoped table or root |
| N1 | the satisfying key is not enforced whenever the reference identifies a parent row. Under MATCH SIMPLE PostgreSQL skips the **whole** key when **any** of its columns is NULL, so for every unique index U of the parent that contains the referenced column and is fully covered by the key (normally the primary key), every key column mapped outside U (the tenant column and any extra column) must be NOT NULL. A `MATCH FULL` key is accepted: it rejects rows that mix NULL and non-NULL key columns. A column that does not identify a parent row on its own (mapped to a non-unique parent column) is not flagged for this. |
| T1 | a `uuid` column named like a tenant reference (`campus`, `school`, `district`, `tenant`, ending `_id`) that is not `school_id`/`district_id` and is in no foreign key. Limits: the match is case-sensitive and needs both the `_id` suffix and the `uuid` type, so names like `site_id`, `org_id`, `school_uuid`, `"Campus_ID"` or a `text` campus code are not caught; and **any** foreign key on the column, even a NOT VALID one or one to an unrelated table, suppresses T1. |

**Reviewed exceptions** are in `private.tenant_reference_exceptions()` and are
changed only by a migration. An exception excuses one finding only: it must
match child, column, parent, **tenant column** and problem (NULL-safe). There
are two, and the suite asserts that the rules report exactly these two when
exceptions are switched off:
- `user_profiles.active_school_id → schools`, tenant column none (B5): a
  per-user preference with no tenant column of its own, not used for
  authorization; tracked as R4-08.
- `district_invitations.membership_id → user_memberships`, tenant column
  `school_id` (N1): district-level invitations have no campus; every row is
  still bound to its district by `district_invitations_membership_district_fkey`.
  A defect on the `district_id` binding of the same reference, or a different
  problem on it, is reported (tested).

**Proven by tests.** `c01_reference_tenancy.sql` §5 builds each defect inside a
savepoint and requires the guard's exact report:
- **G1–G2:** a missing composite key, and a NOT VALID one.
- **G3–G5:** a swapped mapping, a wrong parent tenant column, and a three-column
  mis-mapping. Each key is fully validated, which is the reviewer's fail-open
  shape.
- **G6:** a composite-only key with no single-column seed.
- **G7:** a district child referencing a campus parent.
- **G8:** a nullable tenant column under MATCH SIMPLE.
- **G9:** a reference into a tenant table outside `public`.
- **G10:** a tenant column under another name.
- **G11:** a campus child referencing a district parent.
- **G12:** a new single-column campus reference.
- **Round 5A.2:**
  - **B-1:** a validated key with an extra nullable column. It is reported, both
    alongside the legacy single-column key and as the only key. An ordinary A1
    case manager is shown using that unsafe key to link a District B class.
    The same key with the column NOT NULL is silent.
  - **B4:** `school_id → schools` without the district pairing (with a control),
    and non-tenant columns into both roots.
  - **District binding:** a campus+district child missing its district binding
    (with a control).
  - **Different parent:** a validated binding key that points to a different
    parent.
  - **Partitioned child:** a partitioned table and its partition (with a
    control).
  - **M1 and M2:** M1 mis-mappings into both roots, and M2 onto `district_id`.
  - **T1:** names containing `school`, `district` and `tenant`.
  - **B-3:** a district-binding defect, and a missing campus key, on the excused
    invitations reference.

Every finding is compared in full: child, column, parent, tenant column and
problem. Each of G6, G8, G9 and several 5A.2 probes has a correctly bound
control that must report nothing.

**Mutations.** 27 runner mutations each rewrite the guard to disable or weaken
one specific rule, and each is caught by a guard assertion.
- **Rules covered:** validation, column pairing, both mapping rules (including
  their root and `district_id` branches), N1, the all-schema scan, partitioned
  tables, B2, B3, B4 (both parts), B5, the district binding, parent matching,
  composite seeding, T1 (rule and name pattern), the binding check, and
  exception matching on parent, tenant column and problem.
- **Not covered:** parts of the guard outside this list are not individually
  mutation-tested, and the list is not a proof that the guard is complete. One
  of the Round 5A.1 reviewer's mutations (X14, "exceptions excuse every N1
  finding") is no longer included. With tenant-column matching it can no longer
  change any result (an equivalent mutant), so an adapted version is used
  instead.

**Where it runs, and what that covers.**
- At the end of migration `20261212161000`, which fails if the guard reports
  anything. That checks the schema *as of that migration only*. Later
  migrations are not re-checked by it.
- As the first assertion of the suite's §5 (`baseline (real schema)` must be
  empty). CI runs the suite on a clean rebuild of *all* migrations, so a later
  migration that adds a reference **that the guard's rules report** fails CI.
  A new reference that falls outside those rules (see below) does not. The workflow
  `c01-tenant-isolation.yml` runs on pushes to
  `security/phase-1-tenant-and-identity` and on pull requests into
  `integration/elevated-unified-product`. It does not run on other branches, and
  a schema change made outside the migrations (in the dashboard) is never seen.

**What it does not cover.** The guard does not prove all tenant relationships
in the database. It examines declared foreign keys and the T1 name pattern,
nothing else:
- **References without a foreign key.** A plain `uuid` column with no key is
  invisible unless its name matches T1. For example, `membership_audit_events`
  has no keys by design.
- **Tenant columns that lose their own key (R-4).** The guard does not require
  `school_id`/`district_id` themselves to be anchored to `schools`/`districts`.
  If every foreign key on a tenant column were dropped, the guard would not
  notice. T1 deliberately excludes those two names. In the current schema:
  - every `school_id`/`district_id` column has a validated key to its root,
    except `graduation_requirements.school_id` and `membership_audit_events`;
  - `graduation_requirements.school_id` is anchored through
    `(graduation_plan_id, school_id) → graduation_plans`;
  - `membership_audit_events` is the keyless append-only log.

  This is a residual risk for future migrations, proposed as a separate
  follow-up rule, not fixed here.
- **Tenant columns under other names.**
  - They are caught as B5 only when the table also has a foreign key into a
    tenant table, and as T1 only when the name matches the pattern.
  - A tenant table that uses neither `school_id` nor `district_id` is invisible
    as a *parent*: references into it are not checked.
- **Other paths.** RLS policies, triggers, functions and views are not
  examined.
- **Within-tenant consistency.** For example, whether a progress row's goal
  belongs to the same *student*. That is not a tenancy question.
- **Referential actions.** The guard does not examine actions such as
  `ON UPDATE CASCADE` on a binding key. The record-tenancy triggers are what
  stop tenant columns from changing.
- **Supabase-managed schemas on the real stack.** Schemas such as `auth` and
  `storage` are scanned, and locally they carry no tenant columns. The PG17
  Supabase stack has not been checked here. If a managed table ever matched a
  rule, the guard would report it and the migration would fail. The first CI
  run is where to check.
- **Atomicity of a guard failure.** The guard is the last statement of
  `20261212161000`. Locally:
  - applied as one transaction (`psql -1`), a failure leaves nothing behind;
  - applied in autocommit, the keys and functions created before the guard
    remain. No data is changed either way: the migration contains no data
    changes.

  Whether the Supabase CLI applies each file as one transaction has **not been
  verified** with the real runner. The CI step "Check that a failing migration
  leaves nothing behind" records it on the real stack and fails the job if not.

## 2. Behavior changes

- Any write that links a record to an object on **another campus, even in the
  same district,** is refused with a foreign-key error naming the key. Every
  referenced object here is campus-scoped. Not every screen restricts choices
  to one campus: the master-schedule and inclusion-support pages list teachers
  and periods from every campus the user can see. A cross-campus pick there is
  now refused by these keys. Those pages are tracked as F3 and are unchanged.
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
4. **Locks.** Adding a unique constraint, adding a column and `SET NOT NULL`
   take `ACCESS EXCLUSIVE` locks, which block reads as well as writes. That
   applies to:
   - `graduation_plans` and `graduation_requirements` (R4-01);
   - class_periods, classes, teachers, goals, master_schedule_entries,
     course_offerings, course_selection_windows, student_course_history,
     student_enrollments and `user_memberships` (R4-02).

   Adding the foreign keys takes `SHARE ROW EXCLUSIVE` on each child and parent.
   If the runner applies each file as one transaction, all of these locks are
   held until it commits. Apply in a maintenance window, not during school
   hours.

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
  - the catalog guard tests G1–G12 described in §1
- `run_c01_suite.sh` runs it and 57 new mutation checks (82 in all):
  - each new key
  - the two N-4 keys, which Round 4 showed were untested
  - the fill trigger
  - the requirement tenancy trigger
  - a stub that disables the guard entirely
  - 27 guard rewrites: 13 from Round 5A.1 (one of them, the N1 rewrite,
    retargeted to the new N1 text in Round 5A.2) and 14 new in Round 5A.2

  The runner prints each mutation's failure reason. It counts a mutation as
  caught only when the suite fails on a `C01 FAIL:` assertion.
  - All 57 reference-suite mutations meet that bar.
  - Six older mutations from before Round 5A are caught only by an unrelated
    error. These are the Round 5A.1 review's R-9 cases, and they behave the
    same at `68a0dc5`. They are listed in the runner as known and reported on
    every run; they are not fixed here.
  - Any other incidental catch fails the run.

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
