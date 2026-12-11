# ElevatEd Scheduling + Skyward Implementation Plan

## Product decision

ElevatEd is a scheduling companion to Skyward SMS 2.0, not a replacement SIS.

The initial scheduling workflow is intentionally one-way at the data boundary:

1. Import district-approved Skyward exports into ElevatEd.
2. Build and validate master teacher schedules and student schedules in ElevatEd.
3. Generate Skyward-compatible import files only after administrator approval.
4. Load files into Skyward using the district's supported SkyBuild workflow.
5. Re-export from Skyward and compare the result with the approved ElevatEd version.

No direct Skyward write API is assumed. The actual import contract must be confirmed with Weatherford's Skyward administrator before production export formats are implemented.

SPED case management remains an independent ElevatEd capability. A future approved accommodations feed may be considered, but scheduling must not depend on SPED data.

## Existing application baseline (audited 2026-12-08)

- The product is Next.js 14, React 18, Supabase, and Vercel.
- The preferred public experience and the AI/SPED work are integrated on `integration/elevated-unified-product`.
- This work continues on `feature/scheduling-skyward-ai`, branched from that unified branch.
- `app/master-schedule/page.tsx` is connected to Supabase tables for teachers, class periods, master schedule entries, and inclusion assignments. Its planning workspace stores drafts locally per campus/year and can now load aggregate demand from submitted student course requests.
- `app/student-scheduler/page.tsx` is connected to campus-scoped students, master schedule sections, and student schedule entries; its current manual assignment UI is administrator-only.
- The existing database already has `students`, `teachers`, `class_periods`, `course_offerings`, `master_schedule_entries`, `student_schedule_entries`, `student_course_requests`, `student_course_request_items`, and `school_schedule_configs`.
- The current Supabase database has four campus schedule configurations. At audit time, the core roster, teacher, period, master-schedule, student-schedule, and course-offering tables contained zero rows. No real student data was found in those tables.
- Existing campus configuration includes WHS and NGC as A/B block campuses and Hall and Tison as traditional eight-period campuses. The database currently labels WHS/NGC as 8 periods per day and 8 periods per cycle with A/B rotation; Hall/Tison are 8 periods daily with 7 student courses per cycle. Exact bell/period definitions still need to be loaded and verified.
- Existing AI service code and `/api/ai/schedule` endpoint are present. The endpoint reads schedule structure, teacher counts, master-schedule entries, inclusion assignments, and aggregate demand rows; it pseudonymizes staff and does not send student-level records. AI access remains controlled by global configuration, district settings, module entitlement, role authorization, and rate/audit controls.
- Existing RLS is enabled on the relevant public tables. Schedule records are protected by district/module and school-access policies. Student directory access currently relies on school-admin, case-manager, platform-admin, or student-self access; scheduler-role access to the full student roster is not yet established and must be designed explicitly before the student scheduling workflow can operate for scheduler-only users.


## Student course request workflow (implemented in feature branch)

- Course Offering now reads and writes the existing `course_offerings` table by campus and school year instead of saving the catalog only in browser storage. CSV imports remain an administrator action and require an explicit Save Catalog step.
- `app/course-selection/page.tsx` uses the existing `claim_student_account()` function to bind a verified signed-in student account to exactly one active student record. It displays the active course selection windows and grade-filtered catalog, creates draft requests, allows course choices by required/elective/alternate type, and submits through `submit_student_course_request()`.
- Student request submission uses the existing row-level security policies. The client locks requests after submission; students cannot change the request status. A returned request remains locked because the current database submit function does not permit a returned-to-draft transition.
- `app/course-requests/page.tsx` allows authorized scheduling administrators and course-planning staff to manage/review requests. Only campus/district administrators can open or close selection windows. Review decisions are saved to the existing request records.
- The request dashboard aggregates submitted, under-review, approved, and scheduled primary choices by course. Alternate choices are counted separately.
- The Master Schedule demand workspace can import these aggregate counts directly. It deliberately does not transfer student names or individual course histories into the demand planner.
- Grade-level catalog filtering and aggregate demand calculation are covered by automated unit tests. Prerequisite evaluation is not automated because transcript/history data is not yet integrated; counselors must verify prerequisites and eligibility.
- Student self-service depends on a provisioned authenticated student account matching the verified email on the student record. The unified district/student sign-in experience is still a separate prerequisite, so the route is not exposed in navigation yet.
- Important release blocker: the current request-item RLS insert/update/delete policies check student ownership and window dates but do not consistently enforce the parent request's draft status. The UI locks submitted requests, but direct API calls may bypass that UI lock. Before any real student use, add and stage-test an RLS migration that restricts item insert/update/delete to draft (and an explicitly defined returned workflow), then verify the submit function and resubmission behavior.

## Master schedule presentation (implemented in feature branch)

- `app/master-schedule/page.tsx` is now the read-only schedule list and teacher-availability view. Schedule-entry creation/removal was removed from this view. A/B period setup and the demand/scenario planner remain under Build Schedule.
- `app/master-grid/page.tsx` now reads the same campus/year `master_schedule_entries`, `teachers`, and `class_periods` records as the read-only view and Student Scheduler. It no longer uses the old localStorage-only teacher grid.
- The grid has a read-only matrix and a separate editable sheet mode. In edit mode, sections can be dragged between teacher/period cells, then edited in a selected-section panel. Changes remain browser-local draft state until the administrator selects Save Changes.
- Drag/drop and inline teacher/period/room changes use the shared validation helper. Teacher double-booking, room double-booking, and A/B/Daily overlap rules are checked before a move or edit is accepted.
- Saving updates existing rows, inserts new rows, and soft-deactivates removed rows. These writes are scoped by campus and school year and remain subject to Supabase RLS. The save is a sequence of requests, not a single database transaction; on failure, the UI reloads the database state and reports the error.
- The older no-teacher grid is no longer linked from the primary navigation/workspace because it stores data only in browser localStorage and is not the authoritative schedule. The previous teacher grid is preserved at `/master-grid-legacy` as a clearly labeled browser-only recovery view so any old localStorage entries remain accessible; it is not linked as a normal workspace.
- Current limitations: the master schedule entry schema does not yet carry a `course_offering_id`, so manually added grid sections are free-text and not yet linked back to the course catalog or individual request demand. Teacher qualifications, student-level requests, and room inventory imports still need integration. Skyward publishing/export remains separate and is not implemented.



- Provide a read-only published-style schedule view for inspection by teacher, period, course, and room.
- Provide an editable spreadsheet-like schedule workspace with drag-and-drop section movement, inline edits, and immediate teacher/room/period conflict validation.
- Both views must read the same campus/year schedule records. Editing must remain a draft until an authorized administrator explicitly saves it; publishing/exporting to Skyward remains a separate approval step.
- Retire or clearly label the older localStorage-only master grid tools so they cannot be mistaken for the authoritative schedule editor.

## Target architecture

### 1. Scheduling data model

Use the existing tables as the starting point. Do not create a parallel scheduler or duplicate student/teacher/course records.

- Campus and school-year model: `schools`, `school_schedule_configs`, `class_periods`
- Roster and staff: `students`, `teachers`
- Course catalog: `course_offerings`
- Master schedule: `master_schedule_entries`
- Student schedule: `student_schedule_entries`
- Student course requests: `student_course_requests`, `student_course_request_items`

Before adding columns or tables, inspect current migrations and constraints. Any schema change must be delivered as a reviewed migration in this feature branch and tested against a non-production database. Do not apply migrations to the connected production Supabase project as part of this work.

### 2. Scheduling engine

The deterministic engine—not the language model—must enforce scheduling rules.

Hard constraints:
- A teacher cannot be assigned to overlapping sections.
- A student cannot be assigned to overlapping sections.
- A room cannot be double-booked.
- Room and section capacity cannot be exceeded.
- Campus calendar, rotation day, period, and meeting-pattern rules must be respected.
- Required courses and approved course requests cannot be silently dropped.

Soft constraints:
- Balance section sizes.
- Reduce unnecessary teacher preparations.
- Respect teacher and student preferences when feasible.
- Minimize avoidable changes to existing assignments.
- Balance staffing and room utilization.

Every generated schedule is a draft scenario. It must show unresolved conflicts and require authorized human approval before export.

### 3. AI assistant

Reconnect AI to the scheduling workspaces, rather than making the AI page the only entry point.

AI capabilities:
- Explain course demand, staffing estimates, and schedule conflicts.
- Answer questions about a selected campus and school year.
- Propose multiple schedule scenarios.
- Explain tradeoffs between scenarios.
- Identify missing data and assumptions.
- Help administrators express constraints in natural language.

Safety boundaries:
- AI may propose and explain; it must not directly write schedule records or publish a schedule.
- The deterministic validator checks all proposed assignments.
- Student-level data is excluded from the first scheduling AI release.
- Staff and student identifiers should be minimized or pseudonymized where possible.
- All AI use remains subject to district enablement, model allowlisting, authorization, quotas, and audit logging.
- SPED AI remains separate and advisory.

### 4. Skyward exchange

Create a district-configurable integration layer with:
- Import profiles and field mappings.
- Source-system identifiers and crosswalks.
- File upload, validation, staging, and preview.
- Import run history and row-level error reports.
- Export profiles based on confirmed SkyBuild templates.
- Approval records and immutable export snapshots.
- Post-import reconciliation against a fresh Skyward export.

Never match students using names alone. Use district + source system + stable source student identifier. Do not hard-delete students when they disappear from a file; stage status changes for review.

Do not claim that a generated CSV is Skyward-compatible until it has been tested against Weatherford's actual SkyBuild import layout.

## Delivery sequence

1. Stabilize the unified branch and verify the current preview/build.
2. Correct access and campus/year scoping in the Master Schedule.
3. Replace the hardcoded Student Scheduler preview with a secure, real schedule workspace using existing Supabase tables and fictional demo data only in the isolated demo.
4. Resolve the scheduler-role student roster authorization gap with a reviewed RLS migration; do not broaden student access casually.
5. Add a shared deterministic schedule validation layer and scenario model.
6. Embed the Schedule Assistant in the Master Schedule and Student Scheduler. AI proposals must pass deterministic validation and remain drafts.
7. Implement Skyward import staging and configurable mappings.
8. Implement export generation only after Weatherford supplies the exact SkyBuild import layouts and required field definitions.
9. Run controlled round-trip tests with district-approved test data and a Skyward test environment.

## Initial acceptance criteria

- The Student Scheduler no longer presents hardcoded fictional records as live district schedules.
- Users can only view campus/student schedule data allowed by their authenticated role and RLS.
- Every query is scoped to an authorized district, campus, and school year.
- WHS/NGC A/B and Hall/Tison traditional schedule models remain configurable by campus.
- The same schedule rules are used by manual edits, AI proposals, and import validation.
- AI output is clearly labeled as a recommendation and cannot publish or save a schedule.
- Import previews identify unknown students, courses, sections, periods, teachers, and duplicate source identifiers.
- Export requires explicit approval and uses a district-confirmed SkyBuild layout.
- No production database migrations, real student imports, or live Skyward writes occur without explicit district/user approval.


## Implemented on the feature branch

- Master Schedule now requires an authenticated account with an active district/campus administrator membership and an enabled Scheduling district entitlement.
- Master Schedule now requires an explicit campus selection and scopes teacher, period, master schedule, and inclusion queries to that campus and selected year.
- Master schedule inserts include the required `school_id`; deletions are scoped by both entry and campus.
- Demand-planning browser storage is partitioned by campus and school year.
- Student Scheduler no longer uses hardcoded sample students. It loads the authenticated campus roster, master schedule teaching sections, and current student assignments through existing RLS-protected tables.
- Student Scheduler supports assignment and removal of a student-to-section record, checks same-slot conflicts and section capacity, and shows section enrollment.
- Shared deterministic placement checks now detect teacher double-booking, room double-booking, student double-booking, and section-capacity overflow.
- WHS/NGC Master Schedule now offers a campus-scoped A/B setup action that creates eight distinct cycle slots from the existing eight base periods: Daily Periods 1 and 8, A-day Periods 2/4/6, and B-day Periods 3/5/7. Hall/Tison remain daily.
- The shared validator now compares the underlying period plus its meeting pattern. Daily overlaps both A and B; A and B do not conflict with each other in the same numbered period. Student assignment checks use the same overlap rules.
- The Schedule Assistant receives the same rotation semantics in its system instructions. It remains advisory and does not create or validate proposed assignments.
- Added automated Node test coverage for A/B non-overlap, Daily-to-A/B overlap, same-rotation conflicts, teacher/room validation, student conflicts, and section capacity. Run with `npm run test:scheduling` on Node 22.18+.
- Added a local-only draft scenario planner in Course Demand & Staffing. It calculates section counts, suggests periods using the entered A/B preferences, and estimates available teacher-period capacity using existing assignments and the row's Max Sections load ceiling. It does not assign named teachers, rooms, or write schedule records.
- Added an optional AI review action for a generated scenario. The existing gated Schedule Assistant receives aggregate course demand and sanitized proposed period/staff-capacity summaries; it critiques the draft without changing or publishing it.
- Added automated tests for requested A/B slot placement, Daily-campus periods, Daily occupancy, staffing gaps, missing periods, invalid demand, and the estimated per-teacher section-load ceiling. The latest GitHub Actions run passed all 14 tests and `npx tsc --noEmit`.
- Master Schedule links directly to the AI Schedule Assistant with the selected campus and school year. The assistant reads the matching campus-specific demand plan.
- The AI endpoint accepts a short natural-language scheduling question while retaining prompt-size limits, basic sensitive-data rejection, verified authorization, district AI settings, model allowlisting, quotas, and audit logging.

## Current limitations and next work

- These workflows currently authorize district and campus administrators. A dedicated scheduler/counselor role needs a separately reviewed RLS permission design before it can read full student rosters or edit unpublished schedules.
- A/B cycle slots are represented as distinct `class_periods` rows with explicit `Daily -`, `A Day -`, or `B Day -` labels. Existing unlabelled periods are treated as daily for backward compatibility. This avoids a schema migration for the current WHS/NGC rotation, but future districts with rotating calendars beyond this pattern will need a formal cycle/calendar model.
- Student schedule changes are draft ElevatEd records only. There is no Skyward import/export integration yet.
- The AI Schedule Assistant remains disabled unless the district enables the AI module, approves data use, and configures an allowed model. The deterministic scenario planner is usable without AI and provides a structured starting point for a future AI review. No live AI provider calls or student-level data use are enabled by this work.
- The current database roster and scheduling tables were empty at the time of the initial read-only audit. Live workflow testing requires approved fictional or controlled staging records.

